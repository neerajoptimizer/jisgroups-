import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Montserrat, Poppins } from "next/font/google";
import "./globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { JsonLd } from "@/components/JsonLd";
import { PublicOnly } from "@/components/PublicOnly";
import { WhatsAppFloat } from "@/components/WhatsApp";
import { MobileActions } from "@/components/MobileActions";
import { seoSettings, site } from "@/lib/site";
import { organizationSchema, websiteSchema } from "@/lib/seo";
import { parseSettings } from "@/lib/settings-schema";
import settingsFile from "@/content/settings.json";

// Fail the build with a clear message if content/settings.json was edited into an invalid state.
parseSettings(settingsFile);

const montserrat = Montserrat({ subsets: ["latin"], variable: "--font-montserrat", display: "swap" });
const poppins = Poppins({ subsets: ["latin"], weight: ["300", "400", "500", "600", "700"], variable: "--font-poppins", display: "swap" });

export const metadata: Metadata = {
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

export const viewport: Viewport = {
  themeColor: "#d91414",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Local CMS edits come from filesystem writes outside Next's module graph.
  // Render local previews per request; production still exports static pages.
  if (process.env.NODE_ENV === "development") await connection();
  return (
    <html lang="en-IN" className={`${montserrat.variable} ${poppins.variable}`}>
      <head>
        {/* Google Tag Manager */}
        {site.gtmId && (
          <script
            dangerouslySetInnerHTML={{
              // Not on /admin: the admin dashboard should not load third-party tags.
              __html: `if(location.pathname.split('/')[1]!=='admin')(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${site.gtmId}');`,
            }}
          />
        )}
        {/* End Google Tag Manager */}
      </head>
      <body className="font-sans">
        {/* Google Tag Manager (noscript) */}
        {site.gtmId && (
          <noscript>
            <iframe
              src={`https://www.googletagmanager.com/ns.html?id=${site.gtmId}`}
              height="0"
              width="0"
              style={{ display: "none", visibility: "hidden" }}
            />
          </noscript>
        )}
        {/* End Google Tag Manager (noscript) */}
        <a href="#main" className="sr-only z-[100] rounded bg-brand-600 px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
          Skip to content
        </a>
        <JsonLd data={[organizationSchema(), websiteSchema()]} />
        <PublicOnly>
          <Header />
        </PublicOnly>
        <main id="main" className="pb-16 lg:pb-0">
          {children}
        </main>
        <PublicOnly>
          <Footer />
          {/* Mobile sticky action bar */}
          <MobileActions />
          <WhatsAppFloat />
        </PublicOnly>
      </body>
    </html>
  );
}
