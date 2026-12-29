"use client";

import { createContext, useContext, useEffect } from "react";
import { sectionById, type SectionId, type Settings } from "@/lib/settings-schema";
import type { SettingsFile, SettingsSaved, StorageMode, User } from "./client";

// ---- Routes (kept in the URL hash: /admin is a single static page) ----

export type Route =
  | { page: "dashboard" }
  | { page: "posts" }
  | { page: "post"; slug?: string }
  | { page: "settings"; section: SectionId }
  | { page: "services" }
  /** One service page, by its address on the website. */
  | { page: "service"; path: string }
  | { page: "enquiries"; id?: string }
  | { page: "google-ads" }
  | { page: "activity" };

export function parseRoute(hash: string): Route {
  const h = hash.replace(/^#\/?/, "");
  // Links from the first version of the blog admin.
  if (h === "new" || h === "posts/new") return { page: "post" };
  const post = /^(?:edit|posts)\/([a-z0-9-]+)$/.exec(h);
  if (post) return { page: "post", slug: post[1] };
  if (h === "posts") return { page: "posts" };
  if (h === "activity") return { page: "activity" };
  if (h === "enquiries") return { page: "enquiries" };
  if (h === "google-ads") return { page: "google-ads" };
  const enquiry = /^enquiries\/([a-zA-Z0-9-]{1,80})$/.exec(h);
  if (enquiry) return { page: "enquiries", id: enquiry[1] };
  const settings = /^settings\/([a-z]+)$/.exec(h);
  if (settings && sectionById(settings[1])) return { page: "settings", section: settings[1] as SectionId };
  if (h === "services") return { page: "services" };
  if (h === "services/overview") return { page: "service", path: "/services" };
  if (/^services(?:\/[a-z0-9-]+){1,2}$/.test(h)) return { page: "service", path: `/${h}` };
  return { page: "dashboard" };
}

export function hashOf(r: Route) {
  switch (r.page) {
    case "dashboard":
      return "#/";
    case "posts":
      return "#/posts";
    case "post":
      return r.slug ? `#/posts/${r.slug}` : "#/posts/new";
    case "settings":
      return `#/settings/${r.section}`;
    case "services":
      return "#/services";
    case "service":
      return r.path === "/services" ? "#/services/overview" : `#${r.path}`;
    case "activity":
      return "#/activity";
    case "enquiries":
      return r.id ? `#/enquiries/${r.id}` : "#/enquiries";
    case "google-ads":
      return "#/google-ads";
  }
}

/** Routes that need the admin role (editors only manage blog posts). */
export const adminOnly = (r: Route) => r.page !== "dashboard" && r.page !== "posts" && r.page !== "post";

// ---- Shared state ----

export type SettingsStore = {
  file: SettingsFile | null;
  error: string;
  load: (force?: boolean) => void;
  save: (next: Settings, images: { path: string; data: string }[]) => Promise<SettingsSaved>;
};

export type Library = Record<string, string[]>;
export type SitePage = { path: string; name: string; group: string };

type AdminContextValue = {
  user: User;
  isAdmin: boolean;
  storage: StorageMode;
  enquiriesEnabled: boolean;
  siteUrl: string;
  library: Library;
  pages: SitePage[];
  services: { slug: string; name: string }[];
  navigate: (r: Route) => void;
  /** Marks the open page as having unsaved changes (asks before leaving). */
  setDirty: (dirty: boolean) => void;
  /** Call when the API says the session has ended: shows the sign-in dialog. */
  sessionExpired: () => void;
  /** Re-reads the lists this page got from the server (image library, pages, posts) after a save. */
  refreshContent: () => void;
  settings: SettingsStore;
};

export const AdminContext = createContext<AdminContextValue | null>(null);

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error("useAdmin outside AdminContext");
  return ctx;
}

/** Reports unsaved changes to the app and warns before the tab is closed. */
export function useUnsavedChanges(dirty: boolean) {
  const { setDirty } = useAdmin();
  useEffect(() => {
    setDirty(dirty);
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, setDirty]);
  useEffect(() => () => setDirty(false), [setDirty]);
}
