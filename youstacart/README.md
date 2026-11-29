# YouStaCart — Multi-Vendor E-commerce (Next.js)

Responsive multi-vendor marketplace storefront built with **Next.js 16 (App Router) + Tailwind CSS 4 + TypeScript**.
Brand colours come from the YouStaCart logo: green `#2FAF40`, deep teal `#0B3B43`, orange accent `#FF7A1A`.

## Run locally

```bash
cd youstacart
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
```

## Deploy on Vercel

1. Import the GitHub repo in Vercel → **Add New… → Project**.
2. Set **Root Directory** to `youstacart` (Framework preset: Next.js is auto-detected).
3. Optional env var: `NEXT_PUBLIC_SITE_URL=https://your-domain.com` (used for sitemap / SEO).
4. Deploy.

## Catalogue (3-level categories)

8 categories → 24 sub categories → 72 sub-sub categories, with **3 products in each** (216 products),
9 vendors and 17 brands. All data lives in `lib/data.ts` — edit it to change products, prices, vendors or brands.
Product visuals are illustrated tiles; swap in real photos later when you connect a backend/admin.

## Pages

| Route | Page |
| --- | --- |
| `/` | Home: category mega menu, hero slider, categories, flash deal + countdown, featured products, featured deal, clearance sale, banner, top sellers, deal of the day, latest products, new arrivals, best selling, top rated, brands, per-category rails |
| `/categories` | Full category tree |
| `/category/[cat]`, `/category/[cat]/[sub]`, `/category/[cat]/[sub]/[subsub]` | Listing with filters (price, brand, rating, discount, stock) and sorting |
| `/product/[slug]` | Product detail: gallery, variants, qty, offers, pincode check, seller box, description/specs/reviews tabs, similar & seller products |
| `/products?q=` | Search / all products |
| `/deals`, `/brands`, `/brand/[slug]`, `/vendors`, `/vendor/[slug]` | Deals, brands and vendor storefronts |
| `/cart`, `/checkout`, `/order-success`, `/wishlist` | Cart (coupon `YOUSTA10`), checkout, confirmation, wishlist |
| `/login`, `/register`, `/account`, `/track-order` | Customer account (demo, stored in the browser) |
| `/sell` | Become a seller (vendor registration) |
| `/about`, `/contact`, `/faq`, `/privacy-policy`, `/terms`, `/refund-policy`, `/shipping-policy` | Info & legal |

Cart, wishlist, login and orders are stored in the browser (localStorage) — this is a front-end demo.
Connect a backend (database, auth, Razorpay/Stripe) for real orders and payments.
