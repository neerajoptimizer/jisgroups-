# Node VPS enquiry and admin API

Serve the static Next.js `out/` directory with nginx. This small Node 22+ service
runs the captcha, enquiry and admin dashboard handlers on loopback; it does not serve the
website and needs no production npm dependencies.

## Local development

Run `npm run dev` from the repository root to start both the website and this API. The launcher loads
Next.js development environment files (`.env.development.local`, `.env.local`, `.env.development`,
`.env`, in that order after existing process variables), compiles the API, starts it on an ephemeral
`127.0.0.1` port, and starts Next.js at **http://localhost:3000**. Development-only rewrites forward
admin, captcha and enquiry calls to the API; production builds still use `output: "export"`.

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

The launcher enables **local content storage** for the dashboard. Authenticated saves write directly
to this checkout's `content/settings.json`, `content/blog/*.md` and uploaded files under `public/images/`;
they need no `ADMIN_GITHUB_*` configuration and make no GitHub requests. Changes survive a restart.
Drafts stay out of the public blog; publishing makes them visible in the local preview. Reload the
public page to see saved content. Review the resulting working-tree changes before committing them
through your normal workflow.

The local activity log is kept in the ignored `.jis-admin/` directory. The
store rejects stale edits and paths outside its root, including symlinked content/image directories.
The launcher supplies the private `JIS_ADMIN_LOCAL_ROOT` flag; the Node service accepts this storage
mode only with `NODE_ENV=development`. Production retains its GitHub-backed publishing workflow.
Local storage changes no account, role, origin or session checks.

Local form submissions are saved privately to the ignored `.jis-admin/enquiries/` directory and appear
in the administrator's **Enquiries** tab. Local mode disables all email and webhook notifications, even
when delivery credentials are present, and uses this local directory regardless of `ENQUIRY_DATA_DIR`.
Direct admin reply sending is also disabled by default; the optional explicit opt-in is described below.
Submissions survive a restart and are never committed with website content. The isolated tests below
use temporary folders and fake services, and send no messages. The plain `npx next dev` command starts
only the website; use `npm run dev` when testing the dashboard or forms.

Run the local storage regression checks without touching this checkout's content:

```sh
npm run build:api
npm run test:admin:local
npm run test:enquiries
```

These checks use real admin authentication and the real filesystem store in an isolated temporary
folder. They cover persisted settings/posts/images/activity, actual API process restart, the production
storage gate, draft/publish/delete behavior, concurrent conflicts, failed-save rollback, roles and unsafe
paths. The enquiry checks cover persisted forms, retries, notification/write failures, admin-only
access, search, status/notes, conflicts and actual process restart. `npm run test:api` runs both suites
after the existing GitHub-backed API smoke checks. Every server fixture uses temporary private data.

## Build and service setup

From the repository root:

```sh
npm ci
npm run build
npx tsc -p hosting/node/tsconfig.json
npm run test:api
```

Install the full `build/node/` tree and `out/` together in a release under
`/var/www/jis-group/`, with `/var/www/jis-group/current` pointing at the active
release. The supplied `jis-group-api.service` reads `/etc/jis-group.env` and runs:

```sh
/usr/bin/node /var/www/jis-group/current/build/node/hosting/node/server.js
```

After installing the unit in `/etc/systemd/system/`, run
`sudo systemctl daemon-reload` and `sudo systemctl enable --now jis-group-api`.
Restart `jis-group-api` when switching releases or changing its environment.

The smoke scripts start isolated services on ephemeral ports with temporary private data directories.
Delivery is disabled or mocked; no email or webhook messages are sent.

Keep `/etc/jis-group.env` owned by root with mode `0600`; systemd reads it before
starting the service as the unprivileged `jisgroup` account. Set
`CAPTCHA_SECRET` to at least 32 random characters and optionally `PORT` (default
3410). Email configuration is shared with the Cloudflare handlers:

- `BREVO_API_KEY` or `RESEND_API_KEY`, plus `EMAIL_FROM` with a verified sender;
- `ENQUIRY_TO_EMAIL` for the destination;
- `RECAPTCHA_SITE_KEY` and `RECAPTCHA_SECRET_KEY` to use reCAPTCHA instead of math;
- `ENQUIRY_WEBHOOK_URL` for an optional additional delivery destination;
- `FORMSUBMIT_DISABLED=1` to disable the default FormSubmit fallback, which
  otherwise needs one-time inbox activation.

`SMTP_*` variables are not used by these handlers. Configure the canonical origin
with `NEXT_PUBLIC_SITE_URL` for both the static build and the service if needed.
The shared handler accepts origins `https://jisgroup.in` and
`https://www.jisgroup.in`.

Proxy only `/api/captcha`, `/api/enquiry` and `/api/admin/` to this service.
Preserve the Origin header and overwrite forwarded IP headers; for example:

```nginx
location ~ ^/api/(captcha|enquiry)/?$ {
    client_max_body_size 20k;
    proxy_pass http://127.0.0.1:3410;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header CF-Connecting-IP "";
    proxy_connect_timeout 5s;
    proxy_read_timeout 40s;
}
```

The service additionally enforces a 20,000-byte limit for actual request bodies,
including chunked requests (64 KiB for enquiry-note updates and 16 MB for post and settings saves,
which carry images). It binds only to `127.0.0.1`, accepts forwarded IPs
only from loopback, and limits each outgoing HTTP request to 10 seconds. Keep
`/healthz` private; it reports process readiness, not delivery-provider status.
Use systemd with a dedicated unprivileged user and `Restart=on-failure`.

## Private enquiry inbox

The Node API saves validated form submissions before attempting email/webhook notifications. A successful
public response means the enquiry was stored, even if notification delivery failed. The public response
contains no enquiry ID or contact details. Repeated requests with the same submission ID and data reuse
the stored enquiry; reusing an ID for different data is rejected. Invalid submissions, honeypots and
rate-limited requests are not stored.

Each person can have one open request. A submission from the same phone number (compared by digits,
ignoring `+91` and a leading `0`) or the same email as an enquiry that is still `new` or `contacted`, and
was received within `ENQUIRY_REPEAT_DAYS` days (default 30), is refused with HTTP 409 and
`{ "duplicate": true }`: nothing is stored or sent, and the form tells the visitor that their request is
already with the team, with the phone number for anything urgent. It does not open the thank-you page or
record a lead conversion. Closing the earlier enquiry lets that person send a new one;
`ENQUIRY_REPEAT_DAYS=0` turns the rule off. The check runs inside the store's write queue, so
simultaneous submissions still create one enquiry, and an unreadable old record never blocks a new lead.
The browser also remembers requests it sent in the last day (as hashes) and answers a repeat at once. The
PHP and Cloudflare adapters have no inbox, so they refuse a repeat for 24 hours instead (Cloudflare per
instance, best effort).

Only authenticated `admin` accounts can list, search or update enquiries in `/admin`. The inbox records
the submitted fields, received time, notification outcome, status (`new`, `contacted`, `closed`) and
internal notes. Stale edits are rejected so two admins cannot silently overwrite each other. Inbox access
needs `ADMIN_USERS` and `ADMIN_SESSION_SECRET`, but no GitHub credentials. Enquiries and notes never enter
the public content repository or static export.

Production storage is selected by the absolute `ENQUIRY_DATA_DIR` runtime variable. Its default is
`/var/lib/jis-group/enquiries` on Linux, or `%ProgramData%\JISGroup\enquiries` on Windows. The supplied
systemd unit explicitly uses the Linux path and sets `StateDirectory=jis-group` with mode `0700`.
Systemd creates the private parent directory for `jisgroup` and allows writes there despite
`ProtectSystem=strict`. The store creates private directories and atomic record files; it refuses
symlinked directories and linked records.

Install the updated unit and reload/restart it when enabling this feature on an existing server. Keep
the directory outside `out/`, the release tree and Git. Back it up separately as private customer data;
switching or rolling back website releases must preserve it. The current adapter runs one Node API
process per data directory; do not point multiple workers at the same directory. If you override the
path under systemd, provision ownership and a narrowly scoped writable path in the unit as well.

The PHP and Cloudflare adapters use the shared delivery behavior without this Node filesystem store.
They do not populate the admin inbox unless a separate persistent storage integration is provided.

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
Sending or logging a reply marks a `new` enquiry `contacted`; closed enquiries remain closed.

To send email directly from the production dashboard, configure `BREVO_API_KEY` or `RESEND_API_KEY`
and a verified `EMAIL_FROM` in `/etc/jis-group.env`, then restart the API. These are the same provider
settings used by enquiry notifications. Set optional `ADMIN_REPLY_TO` to the business mailbox that should
receive customer responses; it defaults to `ENQUIRY_TO_EMAIL` (or the configured business inbox).
FormSubmit and `ENQUIRY_WEBHOOK_URL` do not support customer replies. With no configured email provider,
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

Deploy the full `build/node/` tree alongside `out/`. nginx should serve only
`out/`, with clean URL `.html` resolution and a real 404. Do not put source,
environment files, or `build/node/` under the public document root.

For automatic deployment on pushes to `main`, see
[GitHub Actions setup](github-actions.md).

<a id="blog-admin"></a>

## Admin dashboard

`https://jisgroup.in/admin` manages blog posts, shared site content and private enquiries. Its API (`/api/admin/*`) runs in
this Node service; the PHP and Cloudflare enquiry adapters do not implement it. Each content save commits
to GitHub, triggering the normal static build and deployment on the configured deploy branch.

| Role | Permissions |
| --- | --- |
| `editor` | Create, edit, save drafts, publish and delete any blog post; check deployment status |
| `admin` | All editor permissions, plus shared site settings/content, the content activity log and the private enquiry inbox |

Accounts are configured in the server environment, not created through the dashboard. Add these values
to `/etc/jis-group.env`:

- `ADMIN_USERS`: comma-separated `username:role:hash[:2fa-secret]` entries. Generate each account from a
  checkout on any computer with Node 22+ using the commands below.
- `ADMIN_SESSION_SECRET`: at least 32 random characters, e.g. from `openssl rand -base64 48`.
  Sessions last 12 hours; changing this value signs everyone out.
- `ADMIN_GITHUB_TOKEN`: a fine-grained personal access token with *Repository access* set to this
  repository only and *Contents: Read and write* as its only permission. It can push to `main`,
  which deploys the site, so guard it like the deployment key.
- `ADMIN_GITHUB_REPO`: `neerajoptimizer/jisgroups-`.
- `ADMIN_GITHUB_BRANCH`: optional, defaults to `main`. The supplied workflow deploys only `main`.
- `ADMIN_ALLOWED_IPS`: optional, comma-separated exact IP addresses or IPv4 CIDR ranges, e.g.
  `203.0.113.7,198.51.100.0/24`. Empty permits sign-in from any network; a populated list restricts
  every admin API route, including sign-in. IPv6 addresses can be listed exactly; IPv6 CIDR ranges are
  not supported. Nginx must supply the real client address as shown above.

`ADMIN_GITHUB_API` defaults to `https://api.github.com`; leave it unset in production. Tests use it to
point at a local fake GitHub server.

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

Nginx needs the `/api/admin/` block from `nginx-routes.conf` (larger body limit for images and a longer
timeout while GitHub responds) and its `location = /admin` block, which serves the dashboard page with no
caching, framing or indexing and a strict Content-Security-Policy. Copy the file to `/etc/nginx/snippets/jis-group-routes.conf`, then run
`sudo nginx -t && sudo systemctl reload nginx`. Deployments do not change Nginx configuration.

If `main` requires pull requests, the token's account needs the repository's approved exception for
direct content commits; otherwise saves fail with a message that the branch is protected. The dashboard
shows "Updating the website…" until `/deployment.json` reports a commit that includes the change.

### Settings and publishing

Admins edit business/contact information, SEO defaults, social links, per-page titles/descriptions,
registrations, homepage highlights, testimonials, client logos, gallery photos and banners. Settings
are stored in the tracked `content/settings.json`; deploy the version containing this file before
using the settings editor. Posts remain in `content/blog/*.md`, with images under `public/images/`.

Each save commits the content and its new images together. The API detects conflicting edits instead
of overwriting a newer save. A successful save means the commit exists; it becomes public only after
the usual build and deployment succeeds. The build validates the settings and generates static HTML.
Changing settings does not change runtime secrets, user accounts, or the canonical site URL
(`NEXT_PUBLIC_SITE_URL`). Mail delivery destinations still use `ENQUIRY_TO_EMAIL` when configured.

### Migrating from the blog-only dashboard

The service no longer reads `BLOG_ADMINS` or `BLOG_GITHUB_*`, and the account command is now
`npm run admin:user`. Update `/etc/jis-group.env` before restarting the new release:

1. Replace `BLOG_ADMINS` with `ADMIN_USERS`, and assign each account a role. A legacy
   `username:pbkdf2_sha256.…` entry becomes `username:editor:pbkdf2_sha256.…` (or use `admin` for a site
   administrator). The existing PBKDF2 hash remains valid; simply renaming the variable without adding
   the role does not work. Rerun the new CLI when rotating passwords or adding 2FA; new passwords must
   meet its 12-character minimum.
2. Rename `BLOG_GITHUB_TOKEN`, `BLOG_GITHUB_REPO` and `BLOG_GITHUB_BRANCH` to their `ADMIN_GITHUB_*`
   equivalents. Keep the existing token value and repository/branch if their permissions are still correct.
3. Keep `ADMIN_SESSION_SECRET` (or rotate it to sign everyone out), optionally set `ADMIN_ALLOWED_IPS`,
   remove the obsolete variables, and restart `jis-group-api`. Existing sessions must sign in again
   because the new session format binds them to the account's role and credentials.
