/**
 * Slack / Microsoft Teams incoming-webhook notifications.
 *
 * Configuration: values saved on the admin page win; otherwise these env vars
 * (WEEKLY_SUMMARY_DAY / WEEKLY_SUMMARY_TIME are the admin-page names of the
 * weekly settings and are accepted as env vars too):
 *   NOTIFY_WEBHOOK_URL    incoming webhook URL. Empty = notifications off.
 *   NOTIFY_WEBHOOK_TYPE   slack | teams (default: guessed from the URL, else slack)
 *   NOTIFY_WEEKLY_DAY     weekday of the weekly summary: monday..sunday or 0-6 (0 = Sunday),
 *                         or "off" to disable it. Default: friday
 *   NOTIFY_WEEKLY_TIME    local time HH:MM of the weekly summary. Default: 16:00
 *   NOTIFY_TIMEOUT_MS     request timeout. Default: 5000
 *
 * Sending never throws: failures are logged and swallowed.
 */
import type { MatchOutcome } from '@/lib/matchEvents';
import { readSetting } from '@/lib/settingsSource';
import { describeEvents } from '@/lib/matchEvents';

export type WebhookType = 'slack' | 'teams';

export interface NotifyConfig {
  webhookUrl: string | null;
  webhookType: WebhookType;
  /** 0 = Sunday ... 6 = Saturday, null = weekly summary disabled. */
  weeklyDay: number | null;
  weeklyHour: number;
  weeklyMinute: number;
  timeoutMs: number;
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function parseDay(value: string | undefined): number | null {
  const v = (value ?? '').trim().toLowerCase();
  if (!v) return 5; // Friday
  if (['off', 'none', 'false', 'disabled', '-1'].includes(v)) return null;
  if (/^[0-6]$/.test(v)) return Number(v);
  const idx = DAYS.findIndex((d) => d.startsWith(v.slice(0, 3)));
  return idx >= 0 ? idx : 5;
}

function parseTime(value: string | undefined): [number, number] {
  const m = (value ?? '').trim().match(/^(\d{1,2})(?::(\d{2}))?$/);
  if (!m) return [16, 0];
  const h = Math.min(23, Number(m[1]));
  const min = Math.min(59, Number(m[2] ?? 0));
  return [h, min];
}

export function getNotifyConfig(): NotifyConfig {
  const url = (readSetting('NOTIFY_WEBHOOK_URL') ?? '').trim();
  const typeEnv = (readSetting('NOTIFY_WEBHOOK_TYPE') ?? '').trim().toLowerCase();
  const webhookType: WebhookType =
    typeEnv === 'teams' || typeEnv === 'slack'
      ? typeEnv
      : /office\.com|logic\.azure\.com|powerautomate|powerplatform/i.test(url) ? 'teams' : 'slack';
  const [weeklyHour, weeklyMinute] = parseTime(readSetting('WEEKLY_SUMMARY_TIME') ?? process.env.NOTIFY_WEEKLY_TIME);
  const timeout = Number(process.env.NOTIFY_TIMEOUT_MS);
  return {
    webhookUrl: /^https?:\/\//i.test(url) ? url : null,
    webhookType,
    weeklyDay: parseDay(readSetting('WEEKLY_SUMMARY_DAY') ?? process.env.NOTIFY_WEEKLY_DAY),
    weeklyHour,
    weeklyMinute,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : 5000,
  };
}

export function isNotifyEnabled(config: NotifyConfig = getNotifyConfig()): boolean {
  return config.webhookUrl !== null;
}

export interface ChatMessage {
  /** Headline, e.g. "🏆 Alice & Bob beat Carl & Dan 11–3". */
  title: string;
  /** Extra lines (events, stats). */
  lines?: string[];
}

/** Plain text rendering (used as Slack fallback and in logs/previews). */
export function messageToText(msg: ChatMessage): string {
  return [msg.title, ...(msg.lines ?? [])].join('\n');
}

const slackEscape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Slack incoming webhook payload. */
export function buildSlackPayload(msg: ChatMessage): unknown {
  const lines = msg.lines ?? [];
  return {
    text: slackEscape(messageToText(msg)),
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `*${slackEscape(msg.title)}*` } },
      ...(lines.length
        ? [{ type: 'section', text: { type: 'mrkdwn', text: lines.map(slackEscape).join('\n') } }]
        : []),
    ],
  };
}

/**
 * Microsoft Teams payload: an Adaptive Card message. Accepted both by the
 * Teams "Workflows" (Power Automate) webhook and by legacy Incoming Webhook
 * connectors.
 */
export function buildTeamsPayload(msg: ChatMessage): unknown {
  return {
    type: 'message',
    summary: msg.title,
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        contentUrl: null,
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          body: [
            { type: 'TextBlock', text: msg.title, weight: 'Bolder', size: 'Medium', wrap: true },
            ...(msg.lines ?? []).map((line) => ({ type: 'TextBlock', text: line, wrap: true, spacing: 'Small' })),
          ],
        },
      },
    ],
  };
}

/** Post a message. Resolves to true on a 2xx response; never rejects. */
export async function sendNotification(msg: ChatMessage, config: NotifyConfig = getNotifyConfig()): Promise<boolean> {
  if (!config.webhookUrl) return false;
  const payload = config.webhookType === 'teams' ? buildTeamsPayload(msg) : buildSlackPayload(msg);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const res = await fetch(config.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(`[notify] ${config.webhookType} webhook answered ${res.status}: ${body.slice(0, 200)}`);
      return false;
    }
    return true;
  } catch (error) {
    const reason = controller.signal.aborted ? `timed out after ${config.timeoutMs} ms` : String(error);
    console.error(`[notify] ${config.webhookType} webhook failed: ${reason}`);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Fire-and-forget: returns immediately, never throws, never blocks the caller. */
export function sendNotificationInBackground(msg: ChatMessage): void {
  try {
    const config = getNotifyConfig();
    if (!config.webhookUrl) return;
    void sendNotification(msg, config).catch((e) => console.error('[notify] unexpected error', e));
  } catch (error) {
    console.error('[notify] could not queue notification', error);
  }
}

export function matchMessage(outcome: MatchOutcome): ChatMessage {
  const { match, winnerNames, loserNames } = outcome;
  const hi = Math.max(match.team1Score, match.team2Score);
  const lo = Math.min(match.team1Score, match.team2Score);
  return {
    title: `🏆 ${winnerNames.join(' & ')} beat ${loserNames.join(' & ')} ${hi}–${lo}`,
    lines: describeEvents(outcome.events),
  };
}

export function notifyMatchSaved(outcome: MatchOutcome): void {
  sendNotificationInBackground(matchMessage(outcome));
}
