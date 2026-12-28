import type { Metadata, Viewport } from "next";
import { Montserrat, Poppins } from "next/font/google";
import "./globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { JsonLd } from "@/components/JsonLd";
import { PublicOnly } from "@/components/PublicOnly";
import { SiteContactProvider } from "@/components/SiteContact";
import { WhatsAppFloat } from "@/components/WhatsApp";
import { MobileActions } from "@/components/MobileActions";
import { seoSettings, site, siteContact } from "@/lib/site";
import { organizationSchema, websiteSchema } from "@/lib/seo";
import { getServices } from "@/lib/services";
import { AD_PARAM, AD_PARAMS_KEY, THANK_YOU_PATH } from "@/lib/track";

// Every page is rendered when it is requested, from the content database, so a save in /admin is
// live on the next page load. (Nothing is prerendered at build time: the build has no database.)
export const dynamic = "force-dynamic";

// Headings. The only font file preloaded, so the hero image gets the early bandwidth.
const montserrat = Montserrat({ subsets: ["latin"], variable: "--font-montserrat", display: "swap" });
// Body text. Loaded as soon as the stylesheet needs it; the fallback font is size-matched meanwhile.
const poppins = Poppins({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-poppins", display: "swap", preload: false });

export function generateMetadata(): Metadata {
  return {
    metadataBase: new URL(site.url),
    title: {
      default: `Security, Housekeeping & Facility Management Services in India | ${site.name}`,
      template: `%s | ${site.name}`,
    },
    description: site.description,
    applicationName: site.shortName,
    authors: [{ name: site.name, url: site.url }],
    creator: site.name,
    publisher: site.name,
    category: "Business Services",
    keywords: seoSettings.keywords.length ? seoSettings.keywords : undefined,
    formatDetection: { telephone: true, email: true, address: true },
    alternates: { canonical: site.url },
    openGraph: {
      type: "website",
      locale: "en_IN",
      siteName: site.name,
      url: site.url,
      title: `${site.name} — ${site.tagline}`,
      description: site.description,
      images: [{ url: seoSettings.shareImage, alt: site.name }],
    },
    twitter: { card: "summary_large_image" },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
    verification: {
      google: seoSettings.googleVerification || undefined,
      other: seoSettings.bingVerification ? { "msvalidate.01": seoSettings.bingVerification } : undefined,
    },
  };
}

export const viewport: Viewport = {
  themeColor: "#d91414",
  width: "device-width",
  initialScale: 1,
};

/**
 * Google Tag Manager, started once the page has loaded (and the browser is idle), so the tags do not
 * compete with the page's own images, fonts and scripts. Events sent before then wait in dataLayer.
 * On the thank-you page it starts at once: that page load is the lead conversion.
 * The ad click and campaign parameters a visit lands with (gclid, utm_source, …) are kept for this tab,
 * so the thank-you page address still carries them after browsing on (lib/track.ts).
 * Not on /admin: the admin dashboard should not load third-party tags.
 */
const gtmLoader = (id: string) =>
  `if(location.pathname.split('/')[1]!=='admin')(function(w,d,i){w.dataLayer=w.dataLayer||[];` +
  `try{var q=[];new URLSearchParams(location.search).forEach(function(v,k){if(${AD_PARAM}.test(k))q.push(encodeURIComponent(k)+'='+encodeURIComponent(v))});` +
  `if(q.length)sessionStorage.setItem(${JSON.stringify(AD_PARAMS_KEY)},q.join('&'))}catch(e){}` +
  `w.dataLayer.push({'gtm.start':new Date().getTime(),event:'gtm.js'});` +
  `function load(){var j=d.createElement('script');j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+encodeURIComponent(i);d.head.appendChild(j)}` +
  `function idle(){'requestIdleCallback' in w?w.requestIdleCallback(load,{timeout:2000}):setTimeout(load,200)}` +
  `location.pathname===${JSON.stringify(THANK_YOU_PATH)}?load():` +
  `d.readyState==='complete'?idle():w.addEventListener('load',idle,{once:true})})(window,document,${JSON.stringify(id)});`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const gtmId = site.gtmId;
  return (
    <html lang="en-IN" className={`${montserrat.variable} ${poppins.variable}`}>
      <head>{gtmId && <script dangerouslySetInnerHTML={{ __html: gtmLoader(gtmId) }} />}</head>
      <body className="font-sans">
        {gtmId && (
          <noscript>
            <iframe
              src={`https://www.googletagmanager.com/ns.html?id=${encodeURIComponent(gtmId)}`}
              height="0"
              width="0"
              style={{ display: "none", visibility: "hidden" }}
            />
          </noscript>
        )}
        <a href="#main" className="sr-only z-[100] rounded bg-brand-600 px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
          Skip to content
        </a>
        <JsonLd data={[organizationSchema(), websiteSchema()]} />
        <SiteContactProvider value={siteContact(site)}>
          <PublicOnly>
            <Header services={getServices().map(({ slug, name, shortName, summary, icon }) => ({ slug, name, shortName, summary, icon }))} />
          </PublicOnly>
          <main id="main" className="pb-16 lg:pb-0">
            {children}
          </main>
          <PublicOnly>
            <Footer />
            {/* Mobile sticky action bar */}
            <MobileActions />
            <WhatsAppFloat href={site.whatsappHref} name={site.name} />
          </PublicOnly>
        </SiteContactProvider>
      </body>
    </html>
  );
}
