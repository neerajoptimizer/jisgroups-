"use client";

import { createContext, useContext } from "react";
import type { SiteContact } from "@/lib/site-data";

/**
 * Client components cannot read the content database, so the root layout passes them the current
 * contact details (rendered on the server with the latest saved settings).
 */
const SiteContactContext = createContext<SiteContact | null>(null);

export function SiteContactProvider({ value, children }: { value: SiteContact; children: React.ReactNode }) {
  return <SiteContactContext.Provider value={value}>{children}</SiteContactContext.Provider>;
}

export function useSiteContact(): SiteContact {
  const value = useContext(SiteContactContext);
  if (!value) throw new Error("useSiteContact must be used inside <SiteContactProvider>.");
  return value;
}
