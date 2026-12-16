# JIS Business Solutions — Website

Next.js 16 (App Router) + Tailwind CSS 4 + TypeScript website for **JIS Business Solutions Pvt. Ltd.** — security, housekeeping, facility management and manpower outsourcing, built for PAN India SEO.

## Quick start

```bash
npm install
cp .env.example .env.local   # set NEXT_PUBLIC_SITE_URL; local forms need no mail provider
npm run dev                  # website + Node API at http://localhost:3000
npm run build               # static production files in out/
```

The development command compiles and starts the Node API on a private loopback port, then proxies
`/api/admin/*`, `/api/captcha` and `/api/enquiry` through Next.js. Port 3000 must be free; use
`http://localhost:3000` so the existing origin checks and secure session cookie work. Admin sign-in
still requires your configured account and session secret; see [local admin setup](hosting/node/README.md#local-development).
The local dashboard saves directly to this checkout's content and image files, without GitHub credentials.
Local form submissions appear in the admin's private Enquiries inbox; notification emails are disabled locally.
Restart the command after changing server code or environment values. Production builds remain static exports.

## Pages (≈320, all statically generated)

| Route | Purpose |
| --- | --- |
| `/` | Home: hero + proposal form, stats, clients, about, services, why JIS, industries, testimonial, process, PAN India cities, gallery, map + quote form, FAQ, blog |
| `/about`, `/clients`, `/gallery`, `/contact`, `/get-a-quote`, `/careers`, `/faq` | Company pages |
| `/services`, `/services/[service]` | 6 detailed service pages |
| `/services/[service]/[city]` | 240 local landing pages, e.g. `/services/security-guard-services/mumbai` |
| `/industries`, `/industries/[industry]` | 7 industry pages |
| `/locations`, `/locations/[city]` | 40 city hub pages across all regions |
| `/blog`, `/blog/[slug]` | Guides for admin & facility managers |
| `/admin` | Role-based dashboard for blog posts, site settings, shared content and private enquiries; requires the Node API |
| `/privacy-policy`, `/terms`, 404 | Legal & error pages |

## SEO built in

- Per-page `<title>`, meta description, keywords, canonical URL, Open Graph & Twitter cards
- JSON-LD: `Organization`/`LocalBusiness`, `WebSite`, `Service` (with `areaServed` city), `BreadcrumbList`, `FAQPage`, `BlogPosting`
- `sitemap.xml` (all ~311 URLs), `robots.txt`, web manifest, favicons
- Internal-linking mesh: mega-menus, footer "popular searches", nearby-city and other-service links on every local page
- Fast: static HTML, `next/image` (AVIF/WebP), `next/font`, no client JS except header & forms

## Editing content

Editable content is split between the dashboard's files and service/location definitions:

- `content/settings.json` — business/contact details, SEO, social links, page title overrides, registrations, clients, gallery, testimonials, banners and homepage highlights; editable in `/admin`
- `lib/site.ts` — reads these settings for the public website and enquiry emails; navigation remains defined here
- `lib/settings-schema.ts` — shared settings validation used by the build and admin forms/API
- `lib/services.ts` — services, roles, benefits, process, FAQs
- `lib/industries.ts` — industries
- `lib/locations.ts` — cities (add a city here → its city page + 6 service pages + sitemap entries are generated automatically)
- `content/blog/*.md` — blog articles, written in the `/admin` dashboard (see below) or by hand; `lib/blog.ts` loads them
- `lib/local.ts` — templates for city-specific copy

## Admin dashboard

Sign in at `/admin` with an account configured on the Node API server. An **editor** can create, edit,
publish and delete blog posts. An **admin** can also edit the shared site settings and content listed
above, view recent content activity and manage the private enquiry inbox. Accounts and their roles are managed in the server environment,
not in the dashboard; optional authenticator-app two-step sign-in is available.

The Markdown post editor has a live preview that matches the website. Images can be uploaded, pasted
or dropped into the editor; they are resized in the browser. **Save draft** stores a post without showing
it publicly; **Publish** makes it public in the local preview, or after deployment on the production site.

With `npm run dev`, saving writes `content/blog/<slug>.md`, `content/settings.json` and uploaded images
directly to this checkout. Drafts stay out of the public blog; publishing makes the post available in the
local preview. Local changes survive a restart, and `.jis-admin/` holds the ignored local activity data.
No GitHub credentials or deployment are needed for this mode. Review these working-tree changes before
committing them through the usual workflow.

On the production Node service, saving commits the same content files and images to `main` through the
GitHub API. The configured GitHub Actions workflow then builds and deploys the site, and the dashboard shows when the saved commit
is live. Settings are validated at build time. Both posts and settings require a successful rebuild and
deployment before visitors see the change; saving does not modify the running static HTML directly.
A post's web address is fixed after its first save. Production saves remain in Git history; local edits
enter Git history when you commit them.

Setup, role-specific account commands, optional 2FA and migration from the former blog-only accounts:
[Node admin setup](hosting/node/README.md#admin-dashboard). The PHP and Cloudflare adapters currently
provide enquiry/captcha endpoints only; the dashboard requires `/api/admin/*` from the Node service.

## Enquiry forms

Business quote forms ask for company name, your name, phone, work email, city and staff required.
Other enquiry forms retain name, phone and city / location, plus an optional message; on service pages
the service is sent automatically. They post to `/api/enquiry` (validation, honeypot, basic rate limit), then redirect
to `/thank-you` after a confirmed successful response. The Node API first saves each valid submission to a
private persistent inbox. Admins can search it, mark enquiries new/contacted/closed and add internal notes;
editors cannot access it. Filter or select enquiries to export CSV, change statuses in bulk, save reply
drafts and review reply history. The inbox works without GitHub, and changes do not require a website rebuild.

With `npm run dev`, enquiries are kept in the ignored `.jis-admin/enquiries/` directory and notifications
are disabled. Production stores them outside the release directory, normally under
`/var/lib/jis-group/enquiries`; see [private inbox storage](hosting/node/README.md#private-enquiry-inbox).
With `BREVO_API_KEY` or `RESEND_API_KEY` and a verified `EMAIL_FROM` set, the server also sends a notification
to `ENQUIRY_TO_EMAIL` (defaults to the site's Gmail address). A notification failure does not lose a saved
enquiry or ask the visitor to submit it again. Retrying the same submission ID does not create another entry.
Each person can have one open request: a repeat from the same phone number or email, while their earlier
enquiry is new or contacted (up to `ENQUIRY_REPEAT_DAYS`, default 30 days), shows the visitor a notice instead
of creating a second lead, email or conversion. Close the earlier enquiry to accept a new one; see
[one open request per person](hosting/node/README.md#private-enquiry-inbox).

Dashboard email replies require a Brevo or Resend API key and a verified `EMAIL_FROM`. Local development
keeps drafts and reply history and disables sending by default; an explicit development opt-in is documented
below. Email/WhatsApp compose links let an admin send
externally; use **Log as sent externally** only after sending. Incoming customer email replies are not
synced into this inbox. See [reply setup and behavior](hosting/node/README.md#enquiry-exports-and-replies).

`ENQUIRY_WEBHOOK_URL` can additionally forward each enquiry as JSON. Without an email API key,
the production Node and Cloudflare handlers use FormSubmit, which requires one-time inbox activation.
The PHP and Cloudflare adapters retain their delivery-only behavior; they do not provide the persistent
Node inbox unless a storage integration is added.

## Before going live

- Set `NEXT_PUBLIC_SITE_URL` to the real domain and add the site to Google Search Console (verification in `/admin` → SEO, or the `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` fallback), then submit `/sitemap.xml`
- Confirm the PIN code (the old site shows both 201307 and 201309) in `/admin` → Contact & location (`content/settings.json`)
- Update the Google Business Profile with the same name, address and phone (NAP) used on the site

## Hosting on cPanel / any Apache + PHP host

`npm run build` writes the static site to `out/`. Copy `out/` plus `hosting/php/` (its `.htaccess` and `api/`
folder) into `public_html/`, then copy `api/config.sample.php` to `api/config.php` and fill it in. The PHP
endpoints (`/api/captcha`, `/api/enquiry`) replace the Cloudflare Functions and send email with PHP `mail()`.

## Hosting on the VPS

The production domain is `https://jisgroup.in`. Nginx serves `out/` and forwards the form and dashboard
API routes to a Node service. See [hosting/node/README.md](hosting/node/README.md) for build and runtime commands.
The checked-in Nginx and systemd templates use `/var/www/jis-group/current`, port 3410, and
`/etc/jis-group.env`. Keep runtime secrets outside the checkout. `next start` does not serve this static export.

GitHub Actions builds and tests pull requests to `main`, then deploys pushes to `main` with health checks
and rollback. See [GitHub Actions setup](hosting/node/github-actions.md) for the required repository secrets.
