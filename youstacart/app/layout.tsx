import type { Metadata, Viewport } from "next";
import { Poppins } from "next/font/google";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { StoreProvider } from "@/lib/store";
import { SITE } from "@/lib/data";

const font = Poppins({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-body", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: "YouStaCart — Online Shopping for Fashion, Electronics, Home & More", template: "%s | YouStaCart" },
  description: "YouStaCart is India's trusted multi-vendor marketplace. Shop fashion, electronics, home & kitchen, beauty, grocery, toys and sports from verified sellers with fast delivery, COD and easy returns.",
  openGraph: { siteName: "YouStaCart", type: "website", images: ["/logo.png"] },
};

export const viewport: Viewport = { themeColor: "#2faf40" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={font.variable}>
      <body className="font-sans antialiased">
        <StoreProvider>
          <Header />
          <main className="min-h-[60vh]">{children}</main>
          <Footer />
        </StoreProvider>
      </body>
    </html>
  );
}
