"use client";

import { usePathname } from "next/navigation";
import { FileText, Phone } from "lucide-react";
import { ContactLink } from "./ContactLink";
import { WhatsAppIcon } from "./WhatsApp";
import { isLandingPagePath } from "@/lib/landing-routes";
import { useSiteContact } from "./SiteContact";

/** Keep the original mobile action bar, taking quote visitors to the on-page form. */
export function MobileActions() {
  const site = useSiteContact();
  const pathname = usePathname() || "/";
  const service = pathname === "/" ? "Business services" : pathname.split("/")[2]?.replaceAll("-", " ") || "Business services";
  const quoteHref = isLandingPagePath(pathname) ? "#quote" : "/get-a-quote";
  return (
    <nav aria-label="Quick contact" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-ink-100 bg-white shadow-[0_-4px_20px_rgba(0,0,0,0.08)] lg:hidden">
      <ContactLink href={site.phoneHref} action="call" service={service} placement="mobile-bar" className="flex items-center justify-center gap-2 py-4 text-sm font-semibold text-ink-900">
        <Phone className="h-4 w-4 text-brand-600" /> Call
      </ContactLink>
      <ContactLink href={site.whatsappHref} action="whatsapp" service={service} placement="mobile-bar" target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 bg-[#25D366] py-4 text-sm font-semibold text-white">
        <WhatsAppIcon className="h-4 w-4" /> WhatsApp
      </ContactLink>
      <ContactLink href={quoteHref} action="quote" service={service} placement="mobile-bar" className="flex items-center justify-center gap-2 bg-brand-600 py-4 text-sm font-semibold text-white">
        <FileText className="h-4 w-4" /> Free Quote
      </ContactLink>
    </nav>
  );
}
