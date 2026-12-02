import crypto from 'crypto';

export const ADMIN_COOKIE = 'kicker_admin';
export const ADMIN_SESSION_SECONDS = 12 * 60 * 60;

function adminPassword(): string | null {
  const pw = process.env.ADMIN_PASSWORD;
  return pw && pw.length > 0 ? pw : null;
}

export function isAdminConfigured(): boolean {
  return adminPassword() !== null;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

function sign(expiresAt: number, password: string): string {
  return crypto.createHmac('sha256', password).update(`kicker-admin:${expiresAt}`).digest('hex');
}

export function checkPassword(candidate: unknown): boolean {
  const pw = adminPassword();
  if (!pw || typeof candidate !== 'string') return false;
  return safeEqual(candidate, pw);
}

/** Session token: "<expiresAt>.<hmac>". Changing ADMIN_PASSWORD invalidates all sessions. */
export function createAdminToken(): string {
  const pw = adminPassword();
  if (!pw) throw new Error('ADMIN_PASSWORD is not set');
  const expiresAt = Date.now() + ADMIN_SESSION_SECONDS * 1000;
  return `${expiresAt}.${sign(expiresAt, pw)}`;
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function isAdminRequest(request: Request): boolean {
  const pw = adminPassword();
  const token = readCookie(request, ADMIN_COOKIE);
  if (!pw || !token) return false;
  const [expStr, mac] = token.split('.');
  const expiresAt = Number(expStr);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now() || !mac) return false;
  return safeEqual(mac, sign(expiresAt, pw));
}
