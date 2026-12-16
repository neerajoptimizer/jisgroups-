"use client";

import { usePathname } from "next/navigation";

/** Keep the original public-site chrome everywhere except the admin dashboard. */
export function PublicOnly({ children }: { children: React.ReactNode }) {
  const path = usePathname() || "";
  return path === "/admin" || path.startsWith("/admin/") ? null : <>{children}</>;
}
