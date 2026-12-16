"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import type { AdminProps } from "./AdminApp";

// The dashboard runs only in the browser and its code loads only on /admin.
const AdminApp = dynamic(() => import("./AdminApp"), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-svh items-center justify-center bg-muted">
      <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Loading" />
    </div>
  ),
});

export function AdminLoader(props: AdminProps) {
  return <AdminApp {...props} />;
}
