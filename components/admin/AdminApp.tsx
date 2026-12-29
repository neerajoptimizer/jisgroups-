"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { CircleAlert, ExternalLink, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { sectionById, type Settings } from "@/lib/settings-schema";
import { ActivityPage } from "./ActivityPage";
import { AppSidebar } from "./AppSidebar";
import { api, ApiError, type SettingsFile, type SettingsSaved, type StorageMode, type User } from "./client";
import { AdminContext, adminOnly, hashOf, parseRoute, useAdmin, type Library, type Route, type SitePage } from "./context";
import { Dashboard } from "./Dashboard";
import { Login, type AdminSession } from "./Login";
import { PageSeoEditor } from "./PageSeoEditor";
import { PostList } from "./PostList";
import { ServicePageEditor } from "./ServicePageEditor";
import { ServicePages } from "./ServicePages";
import { SettingsEditor } from "./SettingsEditor";
import { stopLeadAlerts } from "./LeadAlerts";
import { EnquiriesPage } from "./EnquiriesPage";
import { GoogleAdsPage } from "./GoogleAdsPage";

// The Markdown editor is the heaviest part of the dashboard: load it only when a post is opened.
const PostEditor = dynamic(() => import("./PostEditor").then((m) => m.PostEditor), {
  loading: () => <Spinner label="Loading the editor…" />,
});

const LEAVE = "You have unsaved changes. Leave without saving?";

export type AdminProps = { siteUrl: string; services: { slug: string; name: string }[]; library: Library; pages: SitePage[] };

export default function AdminApp(props: AdminProps) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [publishing, setPublishing] = useState(false);
  const [storage, setStorage] = useState<StorageMode>(null);
  const [enquiriesEnabled, setEnquiriesEnabled] = useState(false);
  const [fatal, setFatal] = useState("");
  const acceptSession = useCallback((session: AdminSession) => {
    setPublishing(session.publishing);
    setStorage(session.storage ?? null);
    setEnquiriesEnabled(!!session.enquiries);
    setUser(session.user);
  }, []);

  useEffect(() => {
    api<AdminSession>("/me")
      .then(acceptSession)
      .catch((e: ApiError) => (e.status === 401 ? setUser(null) : setFatal(e.message)));
  }, [acceptSession]);

  if (fatal)
    return (
      <Centered>
        <CircleAlert className="mx-auto size-8 text-primary" />
        <p className="mt-3 font-semibold">{fatal}</p>
        <p className="mt-2 text-sm text-muted-foreground">The admin dashboard needs the site&apos;s API server (see hosting/node/README.md).</p>
      </Centered>
    );
  if (user === undefined) return <Centered><Spinner label="Loading…" /></Centered>;
  if (user === null)
    return (
      <Centered>
        <Login onDone={acceptSession} />
      </Centered>
    );
  return <Shell {...props} siteUrl={storage === "local" ? window.location.origin : props.siteUrl} user={user} publishing={publishing} storage={storage} enquiriesEnabled={enquiriesEnabled} onSignedOut={() => setUser(null)} onSessionChange={acceptSession} />;
}

function Shell({ user, publishing, storage, enquiriesEnabled, onSignedOut, onSessionChange, siteUrl, services, library, pages }: AdminProps & { user: User; publishing: boolean; storage: StorageMode; enquiriesEnabled: boolean; onSignedOut: () => void; onSessionChange: (session: AdminSession) => void }) {
  const router = useRouter();
  // Saves are live at once; this only refreshes the dashboard's own lists (new images, new posts).
  const refreshContent = useCallback(() => router.refresh(), [router]);
  const isAdmin = user.role === "admin";
  const allowed = useCallback((r: Route): Route => (adminOnly(r) && !isAdmin ? { page: "dashboard" } : r), [isAdmin]);
  const [route, setRoute] = useState<Route>(() => allowed(parseRoute(window.location.hash)));
  const [pageKey, setPageKey] = useState(0);
  const [expired, setExpired] = useState(false);
  const [checkingConnection, setCheckingConnection] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const routeRef = useRef(route);
  const dirty = useRef(false);
  // A fresh, unconfigured login must not mount API-backed pages. If configuration disappears
  // during reauthentication, keep the existing editor mounted so its unsaved draft survives.
  const contentReady = useRef<number | null>(publishing ? pageKey : null);
  if (publishing) contentReady.current = pageKey;
  const needsContent = route.page !== "dashboard" && route.page !== "enquiries" && route.page !== "google-ads";
  const pageAvailable = !needsContent || publishing;

  const go = useCallback(
    (next: Route, mode: "push" | "replace" | "none" = "push") => {
      next = allowed(next);
      routeRef.current = next;
      setRoute(next);
      setPageKey((k) => k + 1);
      dirty.current = false;
      if (mode === "push") history.pushState(null, "", hashOf(next));
      if (mode === "replace") history.replaceState(null, "", hashOf(next));
      window.scrollTo(0, 0);
    },
    [allowed],
  );

  const navigate = useCallback(
    (next: Route) => {
      if (dirty.current && !confirm(LEAVE)) return;
      go(next);
    },
    [go],
  );

  useEffect(() => {
    history.replaceState(null, "", hashOf(routeRef.current));
    // Back / forward buttons.
    const onPop = () => {
      const next = parseRoute(window.location.hash);
      if (hashOf(next) === hashOf(routeRef.current)) return;
      if (dirty.current && !confirm(LEAVE)) return history.pushState(null, "", hashOf(routeRef.current));
      go(next, "none");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [go]);

  // ---- Site settings: loaded once, shared by every settings page ----
  const [settingsFile, setSettingsFile] = useState<SettingsFile | null>(null);
  const [settingsError, setSettingsError] = useState("");
  const settingsRef = useRef(settingsFile);
  settingsRef.current = settingsFile;
  const settingsLoading = useRef(false);
  const loadSettings = useCallback((force = false) => {
    if (!publishing) return;
    if (settingsLoading.current || (settingsRef.current && !force)) return;
    settingsLoading.current = true;
    setSettingsError("");
    api<SettingsFile>("/settings")
      .then((f) => setSettingsFile(f))
      .catch((e: ApiError) => {
        if (e.status === 401) setExpired(true);
        setSettingsError(e.message);
      })
      .finally(() => (settingsLoading.current = false));
  }, [publishing]);
  const saveSettings = useCallback(
    async (next: Settings, images: { path: string; data: string }[]) => {
      if (!publishing) throw new Error("The content database is not available, so settings cannot be saved.");
      const base = settingsRef.current;
      if (!base) throw new Error("The settings are not loaded.");
      const r = await api<SettingsSaved>("/settings", { settings: next, baseSha: base.sha, images });
      setSettingsFile({ settings: r.settings, sha: r.sha });
      refreshContent();
      return r;
    },
    [publishing, refreshContent],
  );

  async function signOut() {
    if (dirty.current && !confirm(LEAVE)) return;
    await stopLeadAlerts().catch(() => {});
    await api("/logout", {}).catch(() => {});
    dirty.current = false;
    onSignedOut();
  }

  async function checkConnection() {
    if (checkingConnection) return;
    setCheckingConnection(true);
    setConnectionError("");
    try {
      const session = await api<AdminSession>("/me");
      if (session.user.name !== user.name || session.user.role !== user.role) return window.location.reload();
      onSessionChange(session);
      if (!session.publishing) setConnectionError("The API is running, but it cannot open the content database. Check the API log.");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setExpired(true);
      else setConnectionError(e instanceof Error ? e.message : "Could not check the connection.");
    } finally {
      setCheckingConnection(false);
    }
  }

  const setDirty = useCallback((value: boolean) => void (dirty.current = value), []);
  const sessionExpired = useCallback(() => setExpired(true), []);
  const ctx = useMemo(
    () => ({
      user,
      isAdmin,
      storage,
      enquiriesEnabled,
      siteUrl,
      library,
      pages,
      services,
      navigate,
      setDirty,
      sessionExpired,
      refreshContent,
      settings: { file: settingsFile, error: settingsError, load: loadSettings, save: saveSettings },
    }),
    [user, isAdmin, storage, enquiriesEnabled, siteUrl, library, pages, services, navigate, setDirty, sessionExpired, refreshContent, settingsFile, settingsError, loadSettings, saveSettings],
  );

  let page: React.ReactNode;
  switch (route.page) {
    case "dashboard":
      page = <Dashboard key={pageKey} publishing={publishing} />;
      break;
    case "posts":
      page = <PostList key={pageKey} publishing={publishing} />;
      break;
    case "post":
      page = (
        <PostEditor
          key={pageKey}
          slug={route.slug}
          onSaved={(slug) => {
            // Keep the editor mounted (its unsaved image previews live there); only fix the URL.
            const next: Route = { page: "post", slug };
            routeRef.current = next;
            setRoute(next);
            history.replaceState(null, "", hashOf(next));
          }}
        />
      );
      break;
    case "settings":
      page = route.section === "pages" ? <PageSeoEditor key={pageKey} /> : <SettingsEditor key={pageKey} sectionId={route.section} />;
      break;
    case "services":
      page = <ServicePages key={pageKey} />;
      break;
    case "service":
      page = <ServicePageEditor key={pageKey} path={route.path} />;
      break;
    case "activity":
      page = <ActivityPage key={pageKey} />;
      break;
    case "enquiries":
      page = <EnquiriesPage key={pageKey} id={route.id} />;
      break;
    case "google-ads":
      page = <GoogleAdsPage key={pageKey} />;
      break;
  }

  return (
    <AdminContext.Provider value={ctx}>
      <TooltipProvider delayDuration={200}>
        <SidebarProvider>
          <AppSidebar route={route} onSignOut={signOut} />
          <SidebarInset className="min-w-0">
            <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80">
              <SidebarTrigger className="-ml-1" />
              <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
              <Crumbs route={route} />
              <div className="ml-auto flex items-center gap-2">
                {storage === "local" && <Badge variant="outline">Local workspace</Badge>}
                <Button variant="outline" size="sm" asChild className="hidden sm:inline-flex">
                  <a href="/" target="_blank" rel="noopener noreferrer">
                    <ExternalLink /> {storage === "local" ? "View local site" : "View site"}
                  </a>
                </Button>
              </div>
            </header>
            {!publishing && (
              <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
                Website editing needs the content database, which is not available right now.{enquiriesEnabled && isAdmin ? " Your enquiries inbox is available." : ""}
              </div>
            )}
            <div className="w-full flex-1 px-3 py-4 sm:px-4 sm:py-6 md:px-6 lg:px-8">
              {!pageAvailable && (
                <div className="max-w-xl rounded-xl border bg-card p-6" role="status">
                  <h1 className="font-heading text-xl font-semibold">Content database unavailable</h1>
                  <p className="mt-3 text-sm text-muted-foreground">You are signed in, but the server could not open the website&apos;s content database.</p>
                  <p className="mt-3 text-sm text-muted-foreground">Check the API log (it names the database file and the error), fix it, restart the API, then check the connection below.</p>
                  {dirty.current && <p className="mt-3 text-sm font-medium">Your unsaved editor changes are still open. Restore the connection before continuing.</p>}
                  {connectionError && <p role="alert" className="mt-3 text-sm text-destructive">{connectionError}</p>}
                  <Button variant="outline" size="sm" className="mt-4" disabled={checkingConnection} onClick={checkConnection}>
                    {checkingConnection && <Loader2 className="animate-spin" />} Check connection
                  </Button>
                </div>
              )}
              <div hidden={!pageAvailable}>{pageAvailable || contentReady.current === pageKey ? page : null}</div>
            </div>
          </SidebarInset>
        </SidebarProvider>
      </TooltipProvider>

      {expired && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Sign in again">
          <div className="w-full max-w-sm rounded-xl bg-background p-6 shadow-2xl">
            <Login
              note="Your session has ended. Sign in again to continue — nothing you typed is lost."
              onDone={(session) => {
                setExpired(false);
                if (session.user.name !== user.name || session.user.role !== user.role) window.location.reload();
                else onSessionChange(session);
              }}
            />
          </div>
        </div>
      )}
    </AdminContext.Provider>
  );
}

function Crumbs({ route }: { route: Route }) {
  const { navigate, pages } = useAdmin();
  const parts: { label: string; to?: Route }[] = [{ label: "Dashboard", to: { page: "dashboard" } }];
  if (route.page === "posts" || route.page === "post") parts.push({ label: "Blog posts", to: { page: "posts" } });
  if (route.page === "post") parts.push({ label: route.slug ? "Edit post" : "New post" });
  if (route.page === "settings") {
    const s = sectionById(route.section)!;
    parts.push({ label: s.group === "content" ? "Website content" : "Settings" }, { label: s.title });
  }
  if (route.page === "services" || route.page === "service") parts.push({ label: "Service pages", to: { page: "services" } });
  if (route.page === "service") {
    const name = (path: string) => pages.find((p) => p.path === path)?.name ?? path;
    const service = route.path.split("/").slice(0, 3).join("/");
    if (service !== route.path) parts.push({ label: name(service), to: { page: "service", path: service } });
    parts.push({ label: name(route.path) });
  }
  if (route.page === "activity") parts.push({ label: "Activity log" });
  if (route.page === "enquiries") {
    parts.push({ label: "Enquiries", to: { page: "enquiries" } });
    if (route.id) parts.push({ label: "Enquiry details" });
  }
  if (route.page === "google-ads") parts.push({ label: "Google Ads" });
  // Small screens show the open page only, medium ones also the page above it when the trail is long.
  const hidden = (i: number) => (i === parts.length - 1 ? "" : parts.length > 3 && i < parts.length - 2 ? "max-lg:hidden" : "max-md:hidden");
  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap">
        {parts.map((p, i) => {
          const last = i === parts.length - 1;
          return (
            <span key={i} className={`contents ${hidden(i)}`}>
              {i > 0 && <BreadcrumbSeparator className={hidden(i - 1)} />}
              <BreadcrumbItem className={last ? "min-w-0" : "shrink-0 whitespace-nowrap"}>
                {last || !p.to ? (
                  <BreadcrumbPage className="truncate">{p.label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink
                    href={hashOf(p.to)}
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(p.to!);
                    }}
                  >
                    {p.label}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </span>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh items-center justify-center bg-muted p-4">
      <div className="w-full max-w-sm rounded-xl border bg-background p-8 shadow-sm">{children}</div>
    </div>
  );
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted-foreground">
      <Loader2 className="size-5 animate-spin" /> {label}
    </div>
  );
}
