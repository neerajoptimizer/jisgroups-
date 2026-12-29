# JIS Business Solutions — Website

Next.js 16 (App Router) + Tailwind CSS 4 + TypeScript website for **JIS Business Solutions Pvt. Ltd.** — security, housekeeping, facility management and manpower outsourcing, built for PAN India SEO.

## Quick start

```bash
npm install
cp .env.example .env.local   # set NEXT_PUBLIC_SITE_URL; local forms need no mail provider
npm run dev                  # website + Node API at http://localhost:3000
npm run build                # production website server in .next/standalone
npm start                    # run it (port 3000; see hosting/node/README.md for production)
```

The development command compiles and starts the Node API on a private loopback port, then proxies
`/api/admin/*`, `/api/captcha` and `/api/enquiry` through Next.js. Port 3000 must be free; use
`http://localhost:3000` so the existing origin checks and secure session cookie work. Admin sign-in
still requires your configured account and session secret; see [local admin setup](hosting/node/README.md#local-development).
The local dashboard saves to a local content database (`.jis-admin/content.db`), and the local website shows
each save at once. Local form submissions appear in the admin's private Enquiries inbox; notification emails
are disabled locally. Restart the command after changing server code or environment values.

## Pages (≈320, rendered by the Next.js server)

| Route | Purpose |
| --- | --- |
| `/` | Home: hero + proposal form, stats, clients, about, services, why JIS, industries, testimonial, process, PAN India cities, gallery, map + quote form, FAQ, blog |
| `/about`, `/clients`, `/gallery`, `/contact`, `/get-a-quote`, `/careers`, `/faq` | Company pages |
| `/services`, `/services/[service]` | 7 detailed service pages; payroll is not a staffing service and has its own page, `app/services/payroll-services` |
| `/services/[service]/[city]` | 240 local landing pages, e.g. `/services/security-guard-services/mumbai` (all services except payroll) |
| `/industries`, `/industries/[industry]` | 7 industry pages |
| `/locations`, `/locations/[city]` | 40 city hub pages across all regions |
| `/blog`, `/blog/[slug]` | Guides for admin & facility managers |
| `/admin` | Role-based dashboard for blog posts, service pages, site settings, shared content and private enquiries; requires the Node API |
| `/privacy-policy`, `/terms`, 404 | Legal & error pages |

## SEO built in

- Per-page `<title>`, meta description, keywords, canonical URL, Open Graph & Twitter cards
- JSON-LD: `Organization`/`LocalBusiness`, `WebSite`, `Service` (with `areaServed` city), `BreadcrumbList`, `FAQPage`, `BlogPosting`
- `sitemap.xml` (all ~311 URLs), `robots.txt`, web manifest, favicons
- Service pages: every built-in title has at most 60 characters and every description at most 160, no two pages share one,
  and the dashboard checks titles, descriptions, headings, text length and questions while a page is edited (`lib/seo-checks.ts`)
- Internal-linking mesh: mega-menus, footer "popular searches", nearby-city and other-service links on every local page
- Fast (Largest Contentful Paint): pages render in about 10–30 ms from an in-memory copy of the content; images
  are resized and converted to AVIF/WebP (the logo goes from 119 KB to about 1 KB, the hero photo from 190 KB to
  under 30 KB); only the hero image is fetched first; one font is preloaded; Google Tag Manager loads after the page;
  Nginx compresses text and serves built files with long-lived caching over HTTP/2

## Editing content

Site settings, blog posts and changes to the service pages live in the content database and are edited in
`/admin`. The list of services with their built-in text, the industries and the locations are defined in code:

- `content/settings.json` — the initial business/contact details, SEO, social links, page title overrides, registrations, clients, gallery, testimonials, banners and homepage highlights. An empty content database is filled from it once; after that, edit them in `/admin`
- `lib/site.ts` — reads the settings from the content database for the website and enquiry emails; navigation is defined in `lib/site-data.ts`
- `lib/settings-schema.ts` — shared settings validation used by the admin forms and API
- `lib/service-defaults.ts` — the services and the built-in text of their pages; `cityPages: false` gives a service one page for all of India instead of a page per city. What admins change under **Service pages** is stored in the database and wins over this text; `lib/services.ts` gives pages the result
- `lib/service-content.ts` — the fields and limits of the service pages, used by the website, the admin forms and the API
- `lib/industries.ts` — industries
- `lib/locations.ts` — cities (add a city here → its city page + 6 service pages + sitemap entries are generated automatically)
- `content/blog/*.md` — the initial blog articles (also copied into an empty content database once); new and edited posts are written in the `/admin` dashboard, and `lib/blog.ts` loads them from the database
- `lib/local.ts` — built-in templates for city-specific copy

## Admin dashboard

Sign in at `/admin` with an account configured on the Node API server. An **editor** can create, edit,
publish and delete blog posts. An **admin** can also edit the service pages and the shared site settings and content listed
above, view recent content activity and manage the private enquiry inbox. Accounts and their roles are managed in the server environment,
not in the dashboard; optional authenticator-app two-step sign-in is available.

**Service pages** lists `/services`, every service and its city pages, with SEO suggestions for each. A page's editor has its
text, photos, questions and Google listing, with a preview and SEO checks that follow the typing. A field shows the
built-in text until it is changed; emptying it or **Restore original** brings that text back. A service's name, photo, roles,
benefits and process are used on all pages about it. **All city pages at once** writes the text of its city pages with
placeholders such as `{city}`, and a city page edited on its own keeps its own text. Google titles and descriptions are the
same ones as under **Page titles**. Adding or removing a service is a code change.

The Markdown post editor has a live preview that matches the website. Images can be uploaded, pasted
or dropped into the editor; they are resized in the browser. **Save draft** stores a post without showing
it publicly; **Publish** makes it public at once.

Every save goes to the content database (SQLite) on the server, and the website reads it on each request:
a saved post, service page, setting or image is on the website with the next page view, with no build or deployment.
Saves are validated, a conflicting edit is refused instead of overwriting a newer one, and each save keeps
the version it replaced and appears under **Activity**. Uploaded images are stored in the database too. A
post's web address is fixed after its first save.

With `npm run dev`, the dashboard uses a local database, `.jis-admin/content.db` (ignored by Git), first
filled from `content/`. To start again from `content/`, stop the command and delete `.jis-admin/content.db*`.
Dashboard changes are not written back to `content/` or Git: on the server, back up the database instead
(see [content database](hosting/node/README.md#content-database)).

Setup, role-specific account commands, optional 2FA and migration from the former blog-only accounts:
[Node admin setup](hosting/node/README.md#admin-dashboard). The PHP and Cloudflare adapters currently
provide enquiry/captcha endpoints only; the dashboard requires `/api/admin/*` from the Node service.

## Enquiry forms

Business quote forms ask for company name, your name, phone, work email, city and staff required.
Other enquiry forms retain name, phone and city / location, plus an optional email and message; on service pages
the service is sent automatically. They post to `/api/enquiry` (validation, honeypot, basic rate limit).

Lead conversion tracking: only after the server confirms a lead, the form sends `generate_lead` to Google Tag
Manager once and waits for its tags (at most about 2.5 seconds if Tag Manager is blocked), then opens
`/thank-you` with a full page load (`window.location.assign`, never router navigation), so page-load triggers
fire there. Tag Manager starts at once on that page. The address keeps ad click and campaign parameters
(`gclid`, `gbraid`, `wbraid`, `utm_*`, …) from the form page, or else from the page the visit landed on, and cookies
are untouched. Failed, rejected and repeat submissions stay on the form. The thank-you page is served once per
lead: the form sets a short-lived `jis_lead` cookie and `proxy.ts` removes it when serving the page, so opening
`/thank-you` directly, reloading it or returning to it later sends the visitor to the home page.

Google Ads clicks: opening any page with a `gclid`, `gbraid` or `wbraid` in its address keeps the click IDs
in the `jis_click` cookie for 90 days (`proxy.ts`; a newer click replaces an earlier one). Every form posts
to `/api/enquiry`, which saves them with the lead: a form sends those of its own page, otherwise the API reads
the cookie, so a new form needs nothing extra. Such leads show **Google Ads** as their source in the inbox, others
**Other**. Admins see them under **Google Ads**, and Google Ads imports the qualified and won ones from a
password-protected CSV file; see [the lead feed](hosting/node/README.md#google-ads-lead-feed) and the
[Google Ads setup guide in Hinglish](docs/google-ads-setup-hinglish.md).

The Node API first saves each valid submission to a
private persistent inbox. Admins can search it, set each enquiry's status and add remarks from the list;
editors cannot access it. Filter or select enquiries to export CSV, change statuses in bulk, save reply
drafts and review reply history. The inbox is stored separately from the website content.

With `npm run dev`, enquiries are kept in the ignored `.jis-admin/enquiries/` directory and notifications
are disabled. Production stores them outside the release directory, normally under
`/var/lib/jis-group/enquiries`; see [private inbox storage](hosting/node/README.md#private-enquiry-inbox).
With `BREVO_API_KEY` or `RESEND_API_KEY` and a verified `EMAIL_FROM` set, the server also sends a notification
to `ENQUIRY_TO_EMAIL` (defaults to the site's Gmail address). A notification failure does not lose a saved
enquiry or ask the visitor to submit it again. Retrying the same submission ID does not create another entry.
Each person can have one open request: a repeat from the same phone number or email, while their earlier
enquiry is still open (up to `ENQUIRY_REPEAT_DAYS`, default 30 days), shows the visitor a notice instead
of creating a second lead, email or conversion. Mark the earlier enquiry not qualified, won, lost or closed to accept a new one; see
[one open request per person](hosting/node/README.md#private-enquiry-inbox).

Dashboard email replies require a Brevo or Resend API key and a verified `EMAIL_FROM`. Local development
keeps drafts and reply history and disables sending by default; an explicit development opt-in is documented
below. Email/WhatsApp compose links let an admin send
externally; use **Log as sent externally** only after sending. Incoming customer email replies are not
synced into this inbox. See [reply setup and behavior](hosting/node/README.md#enquiry-exports-and-replies).

`ENQUIRY_WEBHOOK_URL` can additionally forward each enquiry as JSON. Without a Brevo or Resend API key,
no enquiry email is sent; the Node API still saves every enquiry in the `/admin` inbox.
The PHP and Cloudflare adapters retain their delivery-only behavior; they do not provide the persistent
Node inbox unless a storage integration is added.

## Before going live

- Set `NEXT_PUBLIC_SITE_URL` to the real domain and add the site to Google Search Console (verification in `/admin` → SEO, or the `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` fallback), then submit `/sitemap.xml`
- Confirm the PIN code (the old site shows both 201307 and 201309) in `/admin` → Contact & location
- Update the Google Business Profile with the same name, address and phone (NAP) used on the site

## Hosting

The website is rendered by a Node.js server from the content database, so it needs a host that runs Node.js
22.12 or newer. Static hosting (the former `out/` export, cPanel/Apache) is no longer supported; the PHP and
Cloudflare adapters only provide the enquiry endpoints.

The production domain is `https://jisgroup.in`, on a VPS. Nginx forwards pages to the website server
(`jis-group-web`, port 3411) and the form and dashboard API routes to the Node API (`jis-group-api`, port
3410). Both use the content database `/var/lib/jis-group/content.db`. See
[hosting/node/README.md](hosting/node/README.md) for setup and runtime commands. Keep runtime secrets in
`/etc/jis-group.env`, outside the checkout.

GitHub Actions builds and tests pull requests to `main`, then deploys pushes to `main` with health checks
and rollback. Only code changes are deployed this way; dashboard edits are live as soon as they are saved.
See [GitHub Actions setup](hosting/node/github-actions.md) for the required repository secrets.
