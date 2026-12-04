# LX Kicker

Track kicker (foosball) matches, ELO, achievements and tournaments.

One PC hosts the app; everyone else (PCs and phones on the office network) just
opens it in a browser and records matches there. A copy of the data is kept in
Google Drive.

## Run it on Windows

1. Install **Node.js LTS** from https://nodejs.org (once).
2. Edit `.env.local` (see [Settings](#settings)) — at least set `ADMIN_PASSWORD`.
3. Double-click **`start-kicker.bat`**.
   The first run installs and builds the app (a few minutes). The window then
   shows the addresses to open, e.g. `http://LX-PC-12:3000` or `http://192.168.1.20:3000`.
4. Keep that window open. Closing it stops the app.

### Let phones and other PCs connect

If a phone says the server is unreachable, double-click **`allow-phones.bat`**
once (it asks for administrator rights). It removes the firewall rules that block
Node.js (Windows creates them when someone clicks *Cancel* on its "allow Node.js?"
prompt) and allows the app's port from company/private addresses, whatever the
network type (office Wi-Fi is often seen as *Public*). `start-kicker.bat` warns
at startup when this is needed.

Phones must be on the same Wi-Fi/network as the host PC (not a guest Wi-Fi or
mobile data). Some office Wi-Fi networks stop devices from talking to each other;
then ask IT to allow it.

### Connect phones: three ways

The **Connect a phone** page in the menu (`/connect`) has one tab per way of
connecting, each with its QR code to scan with the phone's camera:

| Way | When to use it | What phones do |
|---|---|---|
| **Office Wi-Fi** | The PC and the phones are on the same Wi-Fi/network, and that network lets devices talk to each other (not a guest Wi-Fi) | Scan and play |
| **PC hotspot** | The PC is on a guest Wi-Fi. The PC creates its own Wi-Fi with Windows' *Mobile hotspot* (up to 8 phones) | Scan QR 1 to join the PC's Wi-Fi, then QR 2 to open the app |
| **From anywhere** | A public link is set up (see [Public link](#public-link-from-anywhere)): works on any network, mobile data included, with HTTPS | Scan and play |

All three work at the same time and use the same data: a match recorded one way
shows up everywhere. The startup window and the TV screen (`/tv`) show the QR
code of the default way: **Admin → Settings → QR code shown first** (Auto = the
public link if set, else the hotspot when it's on, else the office Wi-Fi).

A phone treats each address as a separate app: add it to the home screen from the
address people will use every day (the public link if there is one).

**PC hotspot.** On the PC running the app: *Settings → Network & internet →
Mobile hotspot* → **On**, and turn off *Power saving* there (otherwise Windows
switches it off when no phone is connected). To turn it on automatically when the
app starts, add `HOTSPOT_AUTOSTART=true` to `.env.local`. The Connect page reads
the hotspot's name and password from Windows and shows a QR code that joins it.
Some Wi-Fi cards can't share while connected to Wi-Fi: Windows then says so on
the Mobile hotspot page. Run `allow-phones.bat` once (firewall).

## Public link (from anywhere)

A [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/)
gives the app an internet address such as `https://kicker.yourcompany.com`. The PC
connects outwards to Cloudflare, so it works on a guest Wi-Fi and nothing has to be
opened on the network. It's free, and HTTPS comes with it (full app install on
phones). Ask IT first: the app becomes reachable from the internet, and the
company's domain must be managed in Cloudflare (or use a domain of your own).

1. In the [Cloudflare dashboard](https://one.dash.cloudflare.com): *Networks →
   Tunnels → Create a tunnel* → *Cloudflared* → name it `kicker` → choose
   **Windows** and copy the token from the command shown (the long text starting
   with `ey`).
2. On the PC running the app, in PowerShell in the app folder:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup-public-link.ps1 -Token <token>
   ```

   It installs Cloudflare's `cloudflared` (with winget) and runs the tunnel as a
   Windows service that starts with the PC.
3. Back in the dashboard, in the tunnel → *Public hostname*: subdomain `kicker`,
   your domain, service **HTTP** `localhost:3000`.
4. **Restrict access to colleagues** (strongly recommended: without it anyone who
   finds the address can record matches): *Access → Applications → Add an
   application → Self-hosted*, the same hostname, and a policy *Allow* → *Emails
   ending in* `@yourcompany.com`. People then log in once with a code sent to
   their work email. Set the session duration to 1 month so phones stay logged in.
5. In the app: **Admin → Settings → Public link** = `https://kicker.yourcompany.com`.

To remove it: `setup-public-link.ps1 -Remove`, then clear the setting.

### TV mode

**TV mode** in the menu (`/tv`) shows the leaderboard, latest results and
tournaments full screen, rotating every 20 seconds. To leave it, move the mouse
or tap the screen: an **Exit TV mode** button appears for a few seconds. **Esc**
also leaves it (press F11 to leave the browser's full screen).

## Install it like an app

- **iPhone (Safari):** Share → *Add to Home Screen*. Opens full screen, like an app.
- **Android (Chrome):** ⋮ → *Add to Home screen* (or *Install app*).
- **PC (Chrome / Edge):** the install icon in the address bar, or ⋮ → *Cast, save and share* → *Install page as app*
  (Edge: … → *Apps* → *Install this site as an app*).

Browsers only allow the full app install (own window, no address bar on Android
and PC) over **HTTPS**. Over plain `http://` you still get a home-screen icon or
shortcut, but on Android and PC it opens in a normal browser tab.

To enable HTTPS, ask IT for a certificate for the host PC's name (for example
`lx-pc-12.yourcompany.local`), trusted by company devices. Put the files in
`C:/KickerData` and add one of these to `.env.local`:

```
HTTPS_PFX=C:/KickerData/kicker.pfx
HTTPS_PFX_PASSPHRASE=...
# or
HTTPS_CERT=C:/KickerData/cert.pem
HTTPS_KEY=C:/KickerData/key.pem
```

Restart the app. It is then served at `https://<pc-name>:3000`.

## Google Drive

The live database stays on the host PC's local disk (`DB_DIR`). SQLite files
must not be written live inside a syncing folder: Drive can upload a
half-written file, which corrupts it. Instead, set `BACKUP_DIR` to a Google
Drive for desktop folder; whenever data changes, the app writes a consistent
copy there within ~30 seconds:

- `BACKUP_DIR/kicker.db` — always the latest data
- `BACKUP_DIR/history/kicker-YYYY-MM-DD.db` — one snapshot per day, last 30 kept

`BACKUP_DIR` can be either:

- the folder path in Google Drive for desktop, e.g. `G:/My Drive/Kicker`. If Drive
  later mounts under another letter (`H:` instead of `G:`), the app finds it;
- or the folder's **share link**, e.g. `https://drive.google.com/drive/folders/1fRs…`.
  This works for a folder shared with you once it's added to your Drive
  (on drive.google.com: right-click → *Organise* → *Add shortcut*) and Google
  Drive for desktop is running. The app can't upload over the internet by itself:
  it always goes through Drive for desktop.

If the folder already contains a database that was used live (`kicker.db-wal`
next to `kicker.db`, e.g. from an older setup), the app moves those files to
`history/replaced-<date>/` (nothing is deleted) before writing its first copy.

**Moving to another host PC:** install the app there, set the same `BACKUP_DIR`,
and start it. If that PC has no local database yet, it restores itself from
`BACKUP_DIR/kicker.db`. Only run one host at a time.

## Admin page

Open **Admin** in the menu (`/admin`) and enter `ADMIN_PASSWORD`. Every admin
action is checked on the server and recorded in the audit log.

- **Settings** — season length, match target score, notification webhook (URL
  and type: Microsoft Teams or Slack), the weekly
  summary day/time, the public link and which QR code is shown first. A value saved here overrides the variable of the same name
  in `.env.local` (`SEASON_LENGTH_MONTHS`, `MATCH_TARGET_SCORE`,
  `NOTIFY_WEBHOOK_URL`, `NOTIFY_WEBHOOK_TYPE`, `WEEKLY_SUMMARY_DAY`,
  `WEEKLY_SUMMARY_TIME`, `PUBLIC_URL`, `CONNECT_DEFAULT`); clear the field to fall back to `.env.local` or the
  default. Code reads them with `getSetting(key, envFallback, default)` from
  `src/lib/settings.ts`, so saved values apply without a restart.
- **Merge players** — pick the duplicate and the player to keep. A preview shows
  what moves (matches, tournament teams and matches, achievements); after you
  confirm, everything is reassigned in one transaction and the duplicate is
  deleted. Refused when both played in the same match (or tournament team/match).
- **Matches** — search recent matches by player name or date and delete one
  (with confirmation). Stats and Elo are recalculated without it.
- **Backups** — shows the backup folder, when the last backup was written and
  the daily snapshots (date, size). **Back up now** writes one immediately.
  A red banner appears when `BACKUP_DIR` is set but unreachable (Google Drive
  for desktop not running, signed out, or its drive letter not visible to the
  app). **Restore** replaces the live data with a snapshot (type `RESTORE` to
  confirm). First the current database is saved as `DB_DIR/pre-restore-<time>.db`
  (and in `BACKUP_DIR/history/`); those copies are listed too, so a restore can
  be undone. Settings and the audit log are kept across a restore.
- **Audit log** — the latest 100 admin actions (settings, merges, deleted
  matches, backups/restores, profile edits) with time and details.

## Export (CSV)

**Export CSV** on the History page (for everyone) and on the admin page
downloads:

- **Matches** — date, the four player names, score, winner, Elo change
- **Players + stats** — rank, Elo (current/highest/lowest), wins, losses, win
  rate, goals, level, streaks, achievements

Formats: **Excel** (UTF-8 with BOM, comma), **Excel (semicolon, EU)** for Excel
with Belgian/Dutch/French/German regional settings, and **Google Sheets**
(plain UTF-8; use *File > Import* in Sheets). Dates are `YYYY-MM-DD HH:MM:SS`
in the host PC's time zone. Direct links: `/api/export/matches?format=excel`,
`/api/export/players?format=sheets`.

## Run automatically (Windows service)

Instead of keeping the `start-kicker.bat` window open, let Windows start the
app and restart it if it stops:

```powershell
powershell -ExecutionPolicy Bypass -File .\install-service.ps1
```

It installs dependencies if needed, builds the app, installs and starts it, and
waits for `/api/health`. Run it again after updating the app. Logs are in
`service\logs\`. To remove it:

```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall-service.ps1
```

**Google Drive and the two modes.** Google Drive for desktop's drive letter
(e.g. `H:`) only exists inside the signed-in user's own Windows session. A
Windows service cannot see it: not as Local System, and not even when it runs
under your own account (a service gets a separate logon session). So the script
has two modes and picks one automatically (`-Mode Auto`):

| Mode | Picked when | Starts | Sees `H:` | Admin needed |
|---|---|---|---|---|
| `LogonTask` | `BACKUP_DIR` is on a drive that is not a fixed local disk (Google Drive) | at your Windows logon (+30 s), hidden; restarted ~10 s after it stops | yes | no |
| `Service` | `BACKUP_DIR` is on a local disk, or empty | at boot, before anyone logs in; restarted after 10/30/60 s | no | yes |

With `LogonTask` the host PC must stay logged in (lock the screen, don't sign
out); after a reboot someone has to log in (or set up automatic sign-in). To run
as a real service with Google Drive, switch Drive for desktop to **Mirror files**,
point `BACKUP_DIR` at the mirrored folder on `C:` (for example
`C:/Users/<you>/My Drive/Kicker`), and run `install-service.ps1 -Mode Service`
as administrator. Either way, the admin page and `/api/health` report it when the
backup folder is unreachable.

Service mode uses [WinSW](https://github.com/winsw/winsw) (Windows Service
Wrapper); the script takes `winsw.exe` from the `node-windows` npm package, so
nothing has to be downloaded by hand. Manage the service in `services.msc`, the
logon task in Task Scheduler (`taskschd.msc`). Options: `-Mode`, `-Port 3000`,
`-Name LXKicker`, `-DryRun` (prepare and check without installing). While either
is running, `start-kicker.bat` just says so and exits.

## Health check

`GET /api/health` (no password) returns HTTP 200 while the database answers
(503 if not). `status` is `ok`, `degraded` (the app works but backups are not
getting through) or `error`. It also reports version, uptime, player/match counts
and `backup`: `configured`, `reachable`, `error`, `lastBackupAt`, `ageSeconds`,
and `stale` (data changed more than 10 minutes after the last backup).

## Admin: editing player profiles

On a player's page, **Edit Profile** asks for the admin password
(`ADMIN_PASSWORD`). Once unlocked (for 12 hours on that device, or until
"Lock admin"), you can change first name, last name, acronym, nickname, and the
profile picture (upload from the computer or phone camera, or paste a link).
Uploaded pictures are cropped to a square, shrunk, and stored in the database, so
they are included in the Drive backup.

Everyone can still record matches and add or retire players without the password.

## Settings

In `.env.local` (not shared/committed — contains the password):

| Setting | Meaning | Example |
|---|---|---|
| `DB_DIR` | Local folder with the live database (empty = the `data` folder next to the app) | `C:/KickerData` |
| `BACKUP_DIR` | Google Drive folder (path or share link) for the copy (empty = off) | `G:/My Drive/Kicker` or `https://drive.google.com/drive/folders/…` |
| `ADMIN_PASSWORD` | Unlocks the admin page and profile editing | (choose one) |
| `PORT` | Port to serve on, default 3000 | `3000` |
| `HOTSPOT_AUTOSTART` | `true` = turn on the Windows Mobile hotspot when the app starts | `true` |
| `SEASON_LENGTH_MONTHS`, `MATCH_TARGET_SCORE`, `NOTIFY_WEBHOOK_URL`, `NOTIFY_WEBHOOK_TYPE`, `WEEKLY_SUMMARY_DAY`, `WEEKLY_SUMMARY_TIME`, `PUBLIC_URL`, `CONNECT_DEFAULT` | Defaults for the [admin page](#admin-page) settings (a value saved there wins) | `3`, `10`, ... |

Use forward slashes in paths. WSL-style paths like `/mnt/c/KickerData` are
also accepted on Windows. Restart the app after changing `.env.local`
(settings saved on the admin page apply immediately).

## Development

```powershell
npm install
npm run dev
```
