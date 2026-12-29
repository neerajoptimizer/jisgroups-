# Node VPS website server and API

The website is rendered by the Next.js server (`jis-group-web`, the standalone build) from the content
database, and this small Node service (`jis-group-api`) runs the captcha, enquiry and admin dashboard
handlers. Both need Node.js 22.12 or newer, listen on loopback behind Nginx and share the content
database: the API saves the admin's changes, and the website shows them with the next page view.

## Local development

Run `npm run dev` from the repository root to start both the website and this API. The launcher loads
Next.js development environment files (`.env.development.local`, `.env.local`, `.env.development`,
`.env`, in that order after existing process variables), compiles the API, starts it on an ephemeral
`127.0.0.1` port, and starts Next.js at **http://localhost:3000**. Development-only rewrites forward
admin, captcha and enquiry calls to the API, as Nginx does in production.

Port 3000 must be free. The launcher deliberately passes an explicit port, so Next.js cannot silently
switch to an origin rejected by the API. It binds to loopback; open the `localhost` address above,
not a LAN address or `http://127.0.0.1:3000`. Session cookies keep their `Secure`, `HttpOnly` and
`SameSite=Strict` attributes; browsers allow secure cookies on localhost. Ctrl+C stops both processes,
including Next.js workers. Restart after editing API code or environment values; API compilation runs
once at startup.

For local admin sign-in, generate your own account with `npm run admin:user -- <username> --role admin`
(optionally add `--2fa`), then put its complete entry in `ADMIN_USERS` in the ignored `.env.development.local`.
Set `ADMIN_SESSION_SECRET` to at least 32 random characters there as well. No account is generated or
authentication skipped by the launcher. Missing configuration is reported by the API and dashboard.
If `ADMIN_ALLOWED_IPS` is set, it still applies locally; the loopback client must be explicitly allowed.

The API also needs a captcha signing secret. If `CAPTCHA_SECRET` is absent or empty, the launcher
generates one in memory for this run and logs that fact without printing it. It never changes an
environment file or generates an admin credential. An existing secret shorter than 32 characters is
reported as a configuration error.

The launcher gives the website and the API one **local content database**, `.jis-admin/content.db`
(ignored by Git). On first use it is filled from this checkout's `content/settings.json` and
`content/blog/*.md`; after that, dashboard saves (uploaded images included) go to the database and the
local website shows them with the next page view. Changes survive a restart. Drafts stay out of the public
blog. To start again from `content/`, stop the launcher and delete `.jis-admin/content.db*`. Dashboard
edits are not written back to `content/`; edit those files by hand to change the starting content of new
installations.

The launcher supplies the private `JIS_ADMIN_LOCAL_ROOT` flag, which the Node service accepts only with
`NODE_ENV=development` (the dashboard then shows a "Local workspace" badge). Local storage changes no
account, role, origin or session checks.

Local form submissions are saved privately to the ignored `.jis-admin/enquiries/` directory and appear
in the administrator's **Enquiries** tab. Local mode disables all email and webhook notifications, even
when delivery credentials are present, and uses this local directory regardless of `ENQUIRY_DATA_DIR`.
Direct admin reply sending is also disabled by default; the optional explicit opt-in is described below.
Submissions survive a restart and are never committed with website content. The isolated tests below
use temporary folders and fake services, and send no messages. The plain `npx next dev` command starts
only the website; use `npm run dev` when testing the dashboard or forms.

Run the regression checks without touching this checkout's content:

```sh
npm run build:api
npm run test:api      # API, admin dashboard, content database and enquiry checks
npm run build
npm run test:web      # the built website server and the API on one database
```

These checks use real admin authentication with temporary databases and folders. The content database
checks cover seeding, saves of settings/posts/service pages/images, revisions, activity, no-op saves, conflicts,
failed-save rollback, a second connection (as the website has), restarts, roles and unsafe input. The
website checks start the built Next.js server and the API together and confirm that saves are on the
website with the next request, uploaded images are served and optimised, drafts stay hidden, unknown
addresses get the full 404 page and pages stay up without the database. The enquiry checks cover
persisted forms, retries, notification/write failures, admin-only access, search, status/notes,
conflicts and actual process restart. No messages are sent.

## Build and service setup

From the repository root:

```sh
npm ci
npm run build        # the website server, assembled in .next/standalone
npm run build:api    # the API, in build/node
npm run test:api
npm run test:web
```

Each release is a folder under `/var/www/jis-group/releases/`, and `/var/www/jis-group/current` points at
the active one. A release contains:

- `web/`: the contents of `.next/standalone` (`server.js`, its `node_modules`, `.next/`, `public/` and
  `content/`). Its `.next/cache` links to `/var/cache/jis-group`, so optimised images survive releases;
- `build/node/`: the API;
- `systemd/`: the two service units below;
- `nginx-routes.conf`: the Nginx routes that match this release (see [Nginx](#nginx)).

GitHub Actions builds this artifact and `deploy.sh` installs it ([GitHub Actions setup](github-actions.md)).
The two systemd units (`jis-group-web.service` and `jis-group-api.service` in this folder) run:

```sh
/usr/bin/node /var/www/jis-group/current/web/server.js                      # jis-group-web, 127.0.0.1:3411
/usr/bin/node /var/www/jis-group/current/build/node/hosting/node/server.js  # jis-group-api, 127.0.0.1:3410
```

Each deployment installs both units in `/etc/systemd/system/` when they are new or changed, reloads
systemd, enables them and restarts both services; if the deployment rolls back, it puts the previous
units back. So change them in the repository, not on the server. Restart `jis-group-api` after changing
its environment file. The website unit reads no environment file: it needs none of the API's secrets.
Both pass `--experimental-sqlite` (needed by Node.js 22.12, accepted by later versions), and `deploy.sh`
checks that `node:sqlite` loads before switching.

The smoke scripts start isolated services on ephemeral ports with temporary private data directories.
Delivery is disabled or mocked; no email or webhook messages are sent.

Keep `/etc/jis-group.env` owned by root with mode `0600`; systemd reads it before
starting the service as the unprivileged `jisgroup` account. Set
`CAPTCHA_SECRET` to at least 32 random characters and optionally `PORT` (default
3410). Email configuration is shared with the Cloudflare handlers:

- `BREVO_API_KEY` or `RESEND_API_KEY`, plus `EMAIL_FROM` with a verified sender;
- `ENQUIRY_TO_EMAIL` for the destination;
- `RECAPTCHA_SITE_KEY` and `RECAPTCHA_SECRET_KEY` to use reCAPTCHA instead of math;
- `ENQUIRY_WEBHOOK_URL` for an optional additional delivery destination.

Without a Brevo or Resend key no enquiry email is sent; enquiries are still saved in the admin inbox.

When the visitor gives an email address (required on business quotes, optional on the short form), they
also get a thank-you email confirming their request. It needs the provider key and a verified `EMAIL_FROM`,
like dashboard replies; their reply goes to `ADMIN_REPLY_TO` (default `ENQUIRY_TO_EMAIL`). It repeats only
the short fields they entered, never their message, and a failed thank-you email never fails the enquiry.

`SMTP_*` variables are not used by these handlers. The canonical origin, `NEXT_PUBLIC_SITE_URL`, is
read when the website is built (the workflow sets `https://jisgroup.in`). The shared handler accepts
origins `https://jisgroup.in` and `https://www.jisgroup.in`.

The API additionally enforces a 20,000-byte limit for actual request bodies,
including chunked requests (64 KiB for enquiry-note updates and 16 MB for post, service page and settings
saves, which carry images). It binds only to `127.0.0.1`, accepts forwarded IPs
only from loopback, and limits each outgoing HTTP request to 10 seconds. Keep its
`/healthz` (port 3410) private; it reports process readiness, not delivery-provider status. The
website's public `https://jisgroup.in/healthz` answers 503 while the content database cannot be read.

### Nginx

`nginx.conf` holds the server blocks (TLS, HTTP/2, the `www` redirect) and includes
`/etc/nginx/snippets/jis-group-routes.conf`. That routes file comes with each release: once both servers
answer, `deploy.sh` installs the release's `nginx-routes.conf` there, checks it with `nginx -t` and
reloads Nginx, and it puts the previous file back if the deployment rolls back. To change routes, edit
`nginx-routes.conf` in the repository. The routes:

- serve built browser files (`/_next/static/`, cached for a year) and the site's own images from disk;
- send pages, `/_next/image`, uploaded images and `/admin` to the website server (port 3411);
- send only `/api/captcha`, `/api/enquiry`, `/api/admin/` and `/feeds/google-ads-leads.csv` to the API (port
  3410), keeping the Origin header and overwriting forwarded IP headers;
- compress text responses and add the security headers; the dashboard page also gets a strict
  Content-Security-Policy and is never framed or indexed.

## Private enquiry inbox

The Node API saves validated form submissions before attempting email/webhook notifications. A successful
public response means the enquiry was stored, even if notification delivery failed. The public response
contains no enquiry ID or contact details. Repeated requests with the same submission ID and data reuse
the stored enquiry; reusing an ID for different data is rejected. Invalid submissions, honeypots and
rate-limited requests are not stored.

Each person can have one open request. A submission from the same phone number (compared by digits,
ignoring `+91` and a leading `0`) or the same email as an enquiry that is still open, and
was received within `ENQUIRY_REPEAT_DAYS` days (default 30), is refused with HTTP 409 and
`{ "duplicate": true }`: nothing is stored or sent, and the form tells the visitor that their request is
already with the team, with the phone number for anything urgent. It does not open the thank-you page or
record a lead conversion. Marking the earlier enquiry `not-qualified`, `won`, `lost` or `closed` lets that person send a new one;
`ENQUIRY_REPEAT_DAYS=0` turns the rule off. The check runs inside the store's write queue, so
simultaneous submissions still create one enquiry, and an unreadable old record never blocks a new lead.
The browser also remembers requests it sent in the last day (as hashes) and answers a repeat at once. The
PHP and Cloudflare adapters have no inbox, so they refuse a repeat for 24 hours instead (Cloudflare per
instance, best effort).

Only authenticated `admin` accounts can list, search or update enquiries in `/admin`. The inbox records
the submitted fields, received time, notification outcome, status (`new`, `not-contacted`, `contacted`,
`qualified`, `not-qualified`, `negotiation`, `won`, `lost`, `closed`) and remarks (stored as `notes`). Stale edits are rejected so two admins cannot silently overwrite each other. Inbox access
needs `ADMIN_USERS` and `ADMIN_SESSION_SECRET`. Enquiries and notes are kept apart from the website content
and never enter Git or a release.

Production storage is selected by the absolute `ENQUIRY_DATA_DIR` runtime variable. Its default is
`/var/lib/jis-group/enquiries` on Linux, or `%ProgramData%\JISGroup\enquiries` on Windows. The supplied
systemd unit explicitly uses the Linux path and sets `StateDirectory=jis-group` with mode `0700`.
Systemd creates the private parent directory for `jisgroup` and allows writes there despite
`ProtectSystem=strict`. The store creates private directories and atomic record files; it refuses
symlinked directories and linked records.

Install the updated unit and reload/restart it when enabling this feature on an existing server. Keep
the directory outside the release tree and Git. Back it up separately as private customer data
([copies made by each deployment](#copies-of-the-leads)); switching or rolling back website releases must preserve it. The current adapter runs one Node API
process per data directory; do not point multiple workers at the same directory. If you override the
path under systemd, provision ownership and a narrowly scoped writable path in the unit as well.

The PHP and Cloudflare adapters use the shared delivery behavior without this Node filesystem store.
They do not populate the admin inbox unless a separate persistent storage integration is provided.

### Google Ads lead feed

Each lead keeps the Google Ads click that brought it (`gclid`, `gbraid`, `wbraid`, from the form or the
`jis_click` cookie), a `source` (`Google Ads` with any click ID, else `Other`) and, in UTC, the first time it
reached a stage: `qualified_at` (`qualified`, `negotiation` or `won`), `converted_at` (`won`) and
`not_qualified_at` (`not-qualified`). They are saved once and later status changes keep them. Leads are JSON
files, so there is no database migration: older files stay as they are and count as `Other`.

Google Ads Data Manager fetches these leads every day as an HTTPS source from
`https://jisgroup.in/feeds/google-ads-leads.csv`, with these columns:

```text
gclid,gbraid,wbraid,email,phone,conversion_name,conversion_time,value,currency
```

- Only leads with a click ID. Each row stays for 60 days from its own time and only while the status fits:
  `Qualified Lead - CRM` for `qualified`, `negotiation` and `won`; `Converted Lead - CRM` for `won` (its
  qualified row stays too); `Not Qualified - CRM` for `not-qualified`, only while an admin has that setting
  on (it is off by default). Other statuses send nothing.
- Times are India time (`2026-12-29 14:30:00+05:30`), emails lowercase, phone numbers `+91XXXXXXXXXX`; an email
  or number that is not usable is left empty. The rules are in `lib/ads-feed.ts`.
- The feed has its own sign-in (HTTP Basic), because Data Manager cannot use an admin login. Set
  `GOOGLE_ADS_FEED_USER` and `GOOGLE_ADS_FEED_PASSWORD` (at least 24 characters) in `/etc/jis-group.env` and
  restart `jis-group-api`; without them the feed answers 503. Twenty wrong passwords from one address block it
  for 15 minutes. Responses are `no-store` and `noindex`.

  ```sh
  # Once, on the server. The password is only shown there: copy it straight into Data Manager.
  printf '\nGOOGLE_ADS_FEED_USER=google-ads\nGOOGLE_ADS_FEED_PASSWORD=%s\n' "$(openssl rand -hex 24)" | sudo tee -a /etc/jis-group.env
  sudo systemctl restart jis-group-api
  ```

  To change the password later, edit that line instead (`sudo nano /etc/jis-group.env`), restart the API and enter
  the new one in Data Manager.

- **Google Ads** in the dashboard lists the leads with a click ID, the rows in the feed and its last fetch
  (time, rows and program; any fetch with the right password counts, a HEAD request does not). The setting and
  the last fetch are in `google-ads-feed.json` in the enquiry directory.

To stop sending leads to Google, remove the password and restart the API; leads keep their click IDs.
The Google Ads side is described in [the Hinglish setup guide](../../docs/google-ads-setup-hinglish.md).

### Copies of the leads

Before it changes anything, each deployment copies the enquiry directory to
`/var/backups/jis-group/leads-<UTC time>-<commit>.tar.gz` (readable by root only) and stops if that fails. The ten
newest copies are kept. Releases from before the lead feed do not know the click IDs and stage times: they show
every lead, but drop those fields from a lead when they save it. So after going back to such a release, restore
only what is needed, by hand:

```sh
sudo tar -tzf /var/backups/jis-group/leads-….tar.gz                                # list the leads in a copy
sudo systemctl stop jis-group-api
# Replaces today's version of this one lead with the copy's; without a name it would replace every lead.
sudo tar -xzpf /var/backups/jis-group/leads-….tar.gz -C /var/lib/jis-group/enquiries ./<lead-id>.json
sudo systemctl start jis-group-api
```

### New-lead alerts

An admin turns alerts on for a phone or browser on the Enquiries page; each new lead then shows a notification there,
also while the dashboard is closed. They use standard Web Push (`server/push.ts`) and need no account or environment
variable. The server's key and the devices are in `push-devices.json` in the enquiry directory: back it up with the
leads, because losing it means every device must turn alerts on again. Devices whose account is no longer an admin
get nothing. The API needs outgoing HTTPS to the browsers' push services (for Chrome, `fcm.googleapis.com`).
The Android app is in [`android/`](../../android/README.md).

### Enquiry exports and replies

Admins can filter by search text, status, service and received date, change the sort order and choose
a page size. Date filters include the full selected days in India time. **Export CSV** downloads every
matching enquiry, including results beyond the current page; a selected export includes only the
selected IDs. CSV uses UTF-8, quotes embedded commas/line breaks and protects spreadsheet formula
prefixes. Treat downloaded files as private customer data.

Bulk status changes check each selected enquiry's version. The result identifies stale or failed
items so the admin can reload those entries; successful changes are retained. Viewing or exporting
records does not change their status.

Each enquiry keeps its own reply drafts and history. The server obtains the recipient from the
saved enquiry and the author from the signed-in administrator. Save a draft before leaving it; drafts
survive API restarts. Email and WhatsApp compose actions open the admin's external app, and do not
claim delivery. **Log as sent externally** is a separate confirmation that the admin already sent it.
Sending or logging a reply marks a `new` or `not-contacted` enquiry `contacted`; other statuses are kept.

To send email directly from the production dashboard, configure `BREVO_API_KEY` or `RESEND_API_KEY`
and a verified `EMAIL_FROM` in `/etc/jis-group.env`, then restart the API. These are the same provider
settings used by enquiry notifications. Set optional `ADMIN_REPLY_TO` to the business mailbox that should
receive customer responses; it defaults to `ENQUIRY_TO_EMAIL` (or the configured business inbox).
`ENQUIRY_WEBHOOK_URL` does not support customer replies. With no configured email provider,
drafts and external compose/log actions still work.

Local development disables direct sending by default, even when provider credentials are present. To
enable explicit **Send email** actions locally, put `ADMIN_REPLY_SEND_IN_PREVIEW=1`, a provider API key
and a verified `EMAIL_FROM` in the ignored `.env.development.local`, then restart `npm run dev`.
This opt-in sends real replies when the admin chooses Send; automatic public-form notifications remain
disabled. Leave it unset for normal development and automated tests.

A send attempt is saved before contacting the provider. Double-clicking or retrying that same attempt
does not send it again. A rejected attempt is shown as failed; a timeout or lost provider response may
have an unknown outcome. Check the provider or your mailbox before making a new attempt in that case.
History preserves the attempt and its result across restarts. Incoming customer email replies are
not downloaded or synced into this dashboard; read them in the receiving mailbox.

Nginx serves files only from the release's `web/public/` and `web/.next/static/`. Do not put source,
environment files, databases or `build/node/` under them.

For automatic deployment on pushes to `main`, see
[GitHub Actions setup](github-actions.md).

<a id="blog-admin"></a>

## Admin dashboard

`https://jisgroup.in/admin` manages blog posts, service pages, shared site content and private enquiries. Its API (`/api/admin/*`) runs in
this Node service; the PHP and Cloudflare enquiry adapters do not implement it. Each content save goes to
the [content database](#content-database) and is on the website with the next page view.

| Role | Permissions |
| --- | --- |
| `editor` | Create, edit, save drafts, publish and delete any blog post |
| `admin` | All editor permissions, plus the service pages, shared site settings/content, the content activity log and the private enquiry inbox |

Accounts are configured in the server environment, not created through the dashboard. Add these values
to `/etc/jis-group.env`:

- `ADMIN_USERS`: comma-separated `username:role:hash[:2fa-secret]` entries. Generate each account from a
  checkout on any computer with Node 22+ using the commands below.
- `ADMIN_SESSION_SECRET`: at least 32 random characters, e.g. from `openssl rand -base64 48`.
  Sessions last 12 hours; changing this value signs everyone out.
- `ADMIN_ALLOWED_IPS`: optional, comma-separated exact IP addresses or IPv4 CIDR ranges, e.g.
  `203.0.113.7,198.51.100.0/24`. Empty permits sign-in from any network; a populated list restricts
  every admin API route, including sign-in. IPv6 addresses can be listed exactly; IPv6 CIDR ranges are
  not supported. Nginx must supply the real client address as shown above.

Generate an administrator and a blog editor with explicit roles:

```sh
npm run admin:user -- neeraj --role admin
npm run admin:user -- writer --role editor
```

The role defaults to `admin` if omitted. The CLI lowercases the username, asks for a password twice
without echoing it, and prints an account entry to paste into `ADMIN_USERS`. Use a password of 12–200
characters. Usernames allow letters, digits, `.`, `_` and `-`, start with a letter/digit, and contain at
most 32 characters. The stored password is a PBKDF2-SHA256 hash, not the password itself.

For optional authenticator-app two-step sign-in:

```sh
npm run admin:user -- neeraj --role admin --2fa
```

Before saving the generated account entry, add its printed setup key to an authenticator app as a
**time-based** account (SHA-1, six digits, 30-second period); the CLI also prints an `otpauth://` setup URI.
Store the complete account entry, including its final secret, in `ADMIN_USERS`. Sign-in then requires
the password and current six-digit code. The setup key and URI contain the same private secret; keep
them out of Git, logs and shared screenshots. There are no recovery codes or dashboard reset flow: a
server operator can rerun the CLI to replace that account and enrol a new key if the authenticator is lost.

After any environment change, run `sudo systemctl restart jis-group-api`. Removing an account or
changing its role, password hash or 2FA key invalidates its previous sessions once the service loads
the new configuration. The session cookie is `HttpOnly`, `Secure`, `SameSite=Strict`, scoped to
`/api/admin`; use HTTPS for production sign-in. POST requests must come from an allowed site origin;
Cloudflare preview origins are refused by the admin API. Failed sign-ins are rate limited by IP and
username.

The dashboard's Nginx routes (a larger body limit for `/api/admin/` saves, which carry images, and the
locked-down `/admin` page) come with each release; see [Nginx](#nginx).

### Settings and publishing

Admins edit business/contact information, SEO defaults, social links, per-page titles/descriptions,
registrations, homepage highlights, testimonials, client logos, gallery photos, banners and the service pages
(`/services`, each service and each of its city pages). Settings, posts, changes to the service pages and the
images uploaded with them are stored in the content database. A service page's row holds only the fields an admin
changed; the rest follows the release's built-in text (`lib/service-defaults.ts`). Each save is validated,
saved with its images in one transaction and on the website with the next page view; the API detects
conflicting edits instead of overwriting a newer save. Changing settings does not change runtime secrets,
user accounts, or the canonical site URL (`NEXT_PUBLIC_SITE_URL`). Mail delivery destinations still use
`ENQUIRY_TO_EMAIL` when configured.

## Content database

Site settings, blog posts, changes to the service pages and the images uploaded in the dashboard live in one SQLite file,
`/var/lib/jis-group/content.db` (`CONTENT_DB_PATH` in both units), in the private state directory the two
services share. `jis-group-api` writes it; `jis-group-web` reads it, keeps the current content in memory
and re-reads only after a save, so pages render in milliseconds. Each save also keeps the version it
replaced (table `revisions`, for service pages `page_revisions`) and an activity entry.

- **First start:** an empty database is filled once from the release's `web/content/` (the repository's
  `content/settings.json` and `content/blog/*.md`). After that `content/` is not read again.
- **Releases and rollbacks** never change saved content; a release only brings code, and creates any table it is the
  first to need, which older releases ignore.
- **If the database cannot be opened**, the website keeps serving the last content it read (else the
  release's `content/`), the enquiry form keeps working, `https://jisgroup.in/healthz` answers 503 and
  dashboard saves are refused. See `journalctl -u jis-group-web -u jis-group-api`.
- **Backups:** the database holds everything edited in the dashboard, and it is not in Git. Copy it with
  SQLite while the services run (`sudo apt install sqlite3`), for example daily from root's crontab:

  ```sh
  # mkdir -m 700 -p /var/backups/jis-group first; crontab needs % written as \%.
  15 3 * * * sqlite3 /var/lib/jis-group/content.db ".backup '/var/backups/jis-group/content-$(date +\%F).db'"
  45 3 * * * find /var/backups/jis-group -name 'content-*.db' -mtime +30 -delete
  ```

  To restore one, stop `jis-group-web` and `jis-group-api`, copy it over `content.db` (and delete
  `content.db-wal` and `content.db-shm`), `chown jisgroup:jisgroup` it, then start both services.

## Moving the VPS from the static site (one time)

Releases built before the website server were static pages (`out/`) that Nginx served itself. The first
deployment with the website server installs the systemd units and the Nginx routes by itself, starts both
services and checks the site through Nginx; if anything fails, it puts the static release, its units and
its routes back. It needs Node.js 22.12 or newer at `/usr/bin/node` and stops before changing anything if
`node:sqlite` does not load (`node --version` shows the version), or if Nginx does not include
`/etc/nginx/snippets/jis-group-routes.conf` as [nginx.conf](nginx.conf) does.

- Ask admins not to edit during that deployment. The first start fills the content database from
  `content/` in the deployed commit: a save made with the old dashboard after that commit stays in Git only.
- Recommended afterwards: in the site's Nginx file, change both `listen 443 ssl;` pairs to the HTTP/2 lines
  in `nginx.conf`, then run `sudo nginx -t && sudo systemctl reload nginx`.
- Remove `ADMIN_GITHUB_TOKEN`, `ADMIN_GITHUB_REPO` and `ADMIN_GITHUB_BRANCH` from `/etc/jis-group.env`
  (no longer used) and delete that token on GitHub.
- Set up the [content database backup](#content-database).

### Migrating from the blog-only dashboard

The service no longer reads `BLOG_ADMINS` or `BLOG_GITHUB_*`, and the account command is now
`npm run admin:user`. Update `/etc/jis-group.env` before restarting the new release:

1. Replace `BLOG_ADMINS` with `ADMIN_USERS`, and assign each account a role. A legacy
   `username:pbkdf2_sha256.…` entry becomes `username:editor:pbkdf2_sha256.…` (or use `admin` for a site
   administrator). The existing PBKDF2 hash remains valid; simply renaming the variable without adding
   the role does not work. Rerun the new CLI when rotating passwords or adding 2FA; new passwords must
   meet its 12-character minimum.
2. Remove `BLOG_GITHUB_TOKEN`, `BLOG_GITHUB_REPO` and `BLOG_GITHUB_BRANCH`: content is saved to the
   content database, not to GitHub.
3. Keep `ADMIN_SESSION_SECRET` (or rotate it to sign everyone out), optionally set `ADMIN_ALLOWED_IPS`,
   remove the obsolete variables, and restart `jis-group-api`. Existing sessions must sign in again
   because the new session format binds them to the account's role and credentials.
