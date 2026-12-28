# CRO audit implementation

## Requirement and sources

Update the original website in place. Keep its header, navigation, footer, typography, image heroes, breadcrumbs, cards and overall page structure while improving enquiry copy, forms and placement of client proof.

`JIS Group Google Ads CRO Audit.pdf` describes conversion hypotheses, not measured results from JIS analytics. Its relevant recommendations are clearer service targeting, earlier client proof, simpler business enquiries and measurable contact actions.

The supplied previews inform service copy, FAQs and photo selection:

- `JIS_security_page_final_preview_v3 (1).png`: security guards.
- `JIS_housekeeping_page_final_preview_v3 (1).png`: commercial housekeeping.
- `JIS housekeeping page preview.png`: facility management and manpower, despite its filename.

The original site's presentation governs this implementation. Existing navigation, service discovery, city links and homepage content remain; the existing FAQ accordion is retained.

## Scope and changes

| Route | Changes within the existing layout |
| --- | --- |
| `/` | Clearer business-services headline and benefit points, primary quote CTA, client logos directly after the hero, six-field hero/closing forms and removal of the poster banner row |
| `/services/security-guard-services` | Security-specific hero copy, benefits, FAQs, client proof, real team photos and quote forms |
| `/services/housekeeping-services` | Commercial housekeeping copy, benefits, FAQs, client proof, relevant photos and quote forms |
| `/services/facility-management-services` | Facility/manpower copy, benefits, FAQs, client proof, relevant photos and quote forms |

City-specific pages and other service pages retain their existing content and short forms. Existing route metadata remains in place.

| Area | Implementation |
| --- | --- |
| Homepage and service content | `app/page.tsx`, `components/ServiceDetail.tsx` and existing shared sections; `lib/service-defaults.ts` supplies the built-in service copy, FAQs and photos (admins can change them under Service pages) |
| Six-field enquiries | Optional business mode in `components/EnquiryForm.tsx`: company, name, phone, work email, city and staff count; service supplied automatically |
| Delivery and validation | `functions/api/enquiry.ts`, `server/mail.ts` and `hosting/php/api/enquiry.php` retain all six fields; Node uses the shared handler; honeypot, origin checks and rate limits remain |
| Mobile contact bar | Original styling in `components/MobileActions.tsx`; Free Quote targets the inline form on these four routes, using `lib/landing-routes.ts` |
| Tracking | `components/ContactLink.tsx` and `lib/track.ts` emit contact events; successful submissions emit `generate_lead` once, then open `/thank-you` with a full page load (see README, Enquiry forms) |
| Public layout | `components/PublicOnly.tsx` preserves the original public header/footer and excludes only the admin dashboard |

No registration numbers or named customer endorsements were invented. Existing role-based testimonials remain; licence details and additional named testimonials require business-provided information.

## Verification

```sh
npm run build
npm run build:api
node hosting/node/enquiry-smoke.mjs
```

Production and API builds passed. Browser checks against the exported homepage and three service pages passed at 320, 390, 768, 1024 and 1200 pixels, retaining the original header and layout with no horizontal overflow. All eight business quote forms passed mocked submission checks; error handling, inline quote focus, single contact events, and existing city/other-service/admin routes also passed. PHP runtime testing was unavailable locally.

Email/webhook delivery and browser form responses are mocked during tests. No real messages are sent by these checks.

## External follow-up

Google Ads negative keywords, campaign destinations, lead follow-up ownership and CRM qualification/offline conversion imports are outside this code change. Data-layer events do not by themselves verify Ads conversion configuration or demonstrate improved conversion rates.
