"use client";

import { useEffect, useState, useId } from "react";
import { ArrowRight, Briefcase, CircleAlert, CircleCheck, FilePlus2, FileSearch, History, Inbox, Info, MapPin, Newspaper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { SectionId, Settings } from "@/lib/settings-schema";
import type { EnquiryList } from "@/lib/enquiries";
import { describe, LiveStatus } from "./ActivityPage";
import { api, ApiError, displayName, formatDate, timeAgo, type Activity, type ListedPost, type ListedServicePage } from "./client";
import { hashOf, useAdmin, type Route } from "./context";
import { StatusBadge } from "./PostList";

type Check = { ok: boolean; info?: boolean; text: string; to: Route };

/** Search-engine and trust checks an admin can act on. */
function seoChecks(s: Settings, posts: ListedPost[] | null, servicePages: ListedServicePage[] | null, pageCount: number): Check[] {
  const to = (section: SectionId): Route => ({ page: "settings", section });
  const missing = s.registrations.items.filter((r) => !r.number).map((r) => r.label);
  const socials = Object.values(s.social).filter(Boolean).length;
  const desc = s.business.description.length;
  const checks: Check[] = [
    { ok: !!s.seo.googleVerification, text: s.seo.googleVerification ? "Google Search Console is verified." : "Verify the website in Google Search Console to see search performance.", to: to("seo") },
    { ok: !!s.seo.gtmId, info: true, text: s.seo.gtmId ? `Analytics tracking is on (${s.seo.gtmId}).` : "Analytics tracking is off (no Google Tag Manager ID).", to: to("seo") },
    {
      ok: socials > 0,
      text: socials ? `${socials} social profile${socials === 1 ? "" : "s"} linked — Google can connect them to JIS.` : "Add your LinkedIn and other profiles so Google can link them to your business.",
      to: to("social"),
    },
    {
      ok: missing.length === 0,
      text: missing.length ? `Add numbers for ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ` and ${missing.length - 3} more` : ""} to show trust badges.` : "All licence and registration badges are shown.",
      to: to("registrations"),
    },
    {
      ok: desc >= 120 && desc <= 160,
      info: desc > 160,
      text:
        desc < 120
          ? "The business description is short for Google results (aim for 120–160 characters)."
          : desc > 160
            ? `The business description is ${desc} characters; Google shows about 160 of them.`
            : "The business description is a good length for Google.",
      to: to("business"),
    },
    {
      ok: s.pages.items.length > 0,
      info: true,
      text: s.pages.items.length ? `${s.pages.items.length} of ${pageCount} pages have custom search titles.` : "Pages use their built-in search titles. Review them under Page titles.",
      to: to("pages"),
    },
  ];
  if (servicePages) {
    const count = servicePages.filter((p) => p.suggestions.length).length;
    checks.push({
      ok: count === 0,
      text: count ? `${count} of ${servicePages.length} service pages ${count === 1 ? "has" : "have"} SEO suggestions.` : `All ${servicePages.length} service pages pass the SEO checks.`,
      to: { page: "services" },
    });
  }
  if (posts) {
    const published = posts.filter((p) => !p.draft);
    const recent = published.some((p) => Date.now() - new Date(p.date).getTime() < 60 * 86400_000);
    checks.push({
      ok: recent,
      info: true,
      text: recent ? "A post was published in the last two months." : "No post in the last two months. Regular articles help the site rank.",
      to: { page: "posts" },
    });
  }
  return checks;
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

export function Dashboard({ publishing }: { publishing: boolean }) {
  const { user, isAdmin, navigate, settings, sessionExpired, pages, storage, enquiriesEnabled } = useAdmin();
  const [posts, setPosts] = useState<ListedPost[] | null>(null);
  const [servicePages, setServicePages] = useState<ListedServicePage[] | null>(null);
  const [activity, setActivity] = useState<Activity[] | null>(null);
  const [error, setError] = useState("");
  const [enquiryCounts, setEnquiryCounts] = useState<EnquiryList["counts"] | null>(null);
  const [enquiryError, setEnquiryError] = useState("");

  useEffect(() => {
    if (!isAdmin || !enquiriesEnabled) return;
    let active = true;
    setEnquiryError("");
    api<EnquiryList>("/enquiries?page=1")
      .then((result) => { if (active) setEnquiryCounts(result.counts); })
      .catch((e: ApiError) => {
        if (!active) return;
        if (e.status === 401) sessionExpired();
        setEnquiryError(e.message);
      });
    return () => { active = false; };
  }, [isAdmin, enquiriesEnabled, sessionExpired]);

  useEffect(() => {
    if (!publishing) return;
    const fail = (e: ApiError) => {
      if (e.status === 401) sessionExpired();
      setError(e.message);
    };
    api<{ posts: ListedPost[] }>("/posts")
      .then((r) => setPosts(r.posts))
      .catch(fail);
    if (isAdmin) {
      settings.load();
      api<{ activity: Activity[] }>("/activity")
        .then((r) => setActivity(r.activity))
        .catch(fail);
      api<{ pages: ListedServicePage[] }>("/service-pages")
        .then((r) => setServicePages(r.pages))
        .catch(fail);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publishing, isAdmin]);

  const s = settings.file?.problem ? undefined : settings.file?.settings;
  const published = posts?.filter((p) => !p.draft).length;
  const drafts = posts?.filter((p) => p.draft).length;
  const checks = isAdmin && s ? seoChecks(s, posts, servicePages, pages.length) : null;
  const link = (r: Route, label: string) => (
    <a
      href={hashOf(r)}
      onClick={(e) => {
        e.preventDefault();
        navigate(r);
      }}
      className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
    >
      {label} <ArrowRight className="size-3.5" />
    </a>
  );

  if (!publishing) return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight">{greeting()}, {displayName(user.name)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{isAdmin && enquiriesEnabled ? "Review website enquiries and keep track of follow-ups." : "Website editing is not configured on this server."}</p>
        </div>
        {isAdmin && enquiriesEnabled && <Button size="sm" onClick={() => navigate({ page: "enquiries" })}><Inbox /> Open enquiries</Button>}
      </div>
      {enquiryError && <p role="alert" className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"><CircleAlert className="size-4 shrink-0" /> Could not load enquiry counts: {enquiryError}</p>}
      {isAdmin && enquiriesEnabled && !enquiryError && <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="New enquiries" value={enquiryCounts?.new} onClick={() => navigate({ page: "enquiries" })} />
        <Stat label="Contacted" value={enquiryCounts?.contacted} onClick={() => navigate({ page: "enquiries" })} />
        <Stat label="Qualified" value={enquiryCounts?.qualified} onClick={() => navigate({ page: "enquiries" })} />
        <Stat label="All enquiries" value={enquiryCounts?.total} onClick={() => navigate({ page: "enquiries" })} />
      </div>}
      <Card><CardHeader><CardTitle>Website editing is unavailable</CardTitle><CardDescription>Posts, gallery and website settings need the content database, which the server could not open. {isAdmin && enquiriesEnabled ? "Your enquiries inbox is connected separately and remains available." : "Ask an administrator to check the server configuration."}</CardDescription></CardHeader></Card>
    </div>
  );

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight">
            {greeting()}, {displayName(user.name)}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {storage === "local" ? "Manage posts, content and settings in this local workspace. Saves update the local site at once; production is unchanged." : isAdmin ? "Manage the website's posts, content and settings. Every save is live on the website at once." : "Write and publish articles for the JIS blog."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && enquiriesEnabled && <Button size="sm" variant="outline" onClick={() => navigate({ page: "enquiries" })}><Inbox /> Enquiries</Button>}
          <Button size="sm" onClick={() => navigate({ page: "post" })} disabled={!publishing}>
            <FilePlus2 /> New post
          </Button>
          {isAdmin && (
            <Button size="sm" variant="outline" onClick={() => navigate({ page: "services" })}>
              <Briefcase /> Service pages
            </Button>
          )}
          {isAdmin && (
            <Button size="sm" variant="outline" onClick={() => navigate({ page: "settings", section: "contact" })}>
              <MapPin /> Contact details
            </Button>
          )}
          {isAdmin && (
            <Button size="sm" variant="outline" onClick={() => navigate({ page: "settings", section: "pages" })}>
              <FileSearch /> Page titles
            </Button>
          )}
        </div>
      </div>

      {error && (
        <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          <CircleAlert className="size-4" /> {error}
        </p>
      )}
      {enquiryError && <p role="alert" className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"><CircleAlert className="size-4 shrink-0" /> Could not load enquiry counts: {enquiryError}</p>}
      {isAdmin && settings.file?.problem && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive" role="alert">
          <CircleAlert className="size-4 shrink-0" />
          <p className="min-w-0 flex-1">The saved website settings need repair: {settings.file.problem.message}</p>
          <Button variant="outline" size="sm" onClick={() => navigate({ page: "settings", section: settings.file!.problem!.section })}>
            Review settings
          </Button>
        </div>
      )}

      <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${isAdmin ? enquiriesEnabled && !enquiryError ? "xl:grid-cols-5" : "xl:grid-cols-4" : "lg:grid-cols-3"}`}>
        {isAdmin && enquiriesEnabled && !enquiryError && <Stat label="New enquiries" value={enquiryCounts?.new} onClick={() => navigate({ page: "enquiries" })} />}
        <Stat label={storage === "local" ? "Published locally" : "Published posts"} value={published} onClick={() => navigate({ page: "posts" })} />
        <Stat label="Drafts" value={drafts} onClick={() => navigate({ page: "posts" })} />
        {isAdmin ? (
          <>
            <Stat label="Clients shown" value={s?.clients.items.length} onClick={() => navigate({ page: "settings", section: "clients" })} />
            <Card size="sm" className="max-sm:col-span-2">
              <CardHeader>
                <CardDescription>{storage === "local" ? "Local website" : "Website"}</CardDescription>
              </CardHeader>
              <CardContent>
                <LiveStatus storage={storage} />
              </CardContent>
            </Card>
          </>
        ) : (
          <Stat label="Your posts" value={posts?.filter((p) => p.author.toLowerCase() === displayName(user.name).toLowerCase()).length} onClick={() => navigate({ page: "posts" })} />
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {checks && (
          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle>SEO & trust checks</CardTitle>
              <CardDescription>Quick wins for how JIS appears on Google.</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-3">
                {checks.map((c, i) => (
                  <li key={i} className="flex items-start gap-3">
                    {c.ok ? (
                      <CircleCheck className="mt-0.5 size-4 shrink-0 text-green-600" />
                    ) : c.info ? (
                      <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
                    )}
                    <span className="flex-1 text-sm">{c.text}</span>
                    {!c.ok && link(c.to, "Fix")}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        <Card className={checks ? "lg:col-span-2" : "lg:col-span-5"}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Newspaper className="size-4" /> Recent posts
            </CardTitle>
            <CardAction>{link({ page: "posts" }, "All posts")}</CardAction>
          </CardHeader>
          <CardContent>
            {!posts ? (
              <div className="grid gap-3">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            ) : posts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No posts yet.</p>
            ) : (
              <ul className="grid gap-3">
                {posts.slice(0, 5).map((p) => (
                  <li key={p.slug} className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <a
                        href={hashOf({ page: "post", slug: p.slug })}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate({ page: "post", slug: p.slug });
                        }}
                        className="line-clamp-1 text-sm font-medium hover:text-primary"
                      >
                        {p.title || p.slug}
                      </a>
                      <p className="text-xs text-muted-foreground">{formatDate(p.date)}</p>
                    </div>
                    <StatusBadge draft={p.draft} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {isAdmin && (
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="size-4" /> Recent changes
              </CardTitle>
              <CardAction>{link({ page: "activity" }, "Activity log")}</CardAction>
            </CardHeader>
            <CardContent>
              {!activity ? (
                <div className="grid gap-3">
                  {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className="h-6" />
                  ))}
                </div>
              ) : activity.length === 0 ? (
                <p className="text-sm text-muted-foreground">No changes yet.</p>
              ) : (
                <ul className="grid gap-2.5">
                  {activity.slice(0, 6).map((a) => {
                    const d = describe(a);
                    return (
                      <li key={a.sha} className="flex flex-wrap items-baseline gap-x-3 text-sm">
                        <span className="min-w-0 flex-1 truncate">{d.what}</span>
                        <span className="text-xs text-muted-foreground">
                          {d.who} · {timeAgo(a.date)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, onClick }: { label: string; value: number | undefined; onClick: () => void }) {
  const id = useId();
  // The whole card is clickable; the real button is the label, stretched over the card.
  return (
    <Card size="sm" className="relative transition-colors hover:bg-muted/40 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
      <CardHeader>
        <CardDescription>
          <button type="button" onClick={onClick} aria-describedby={id} className="text-left outline-none after:absolute after:inset-0">
            {label}
          </button>
        </CardDescription>
        <CardTitle id={id} className="text-3xl tabular-nums">
          {value === undefined ? <Skeleton className="h-9 w-12" /> : value}
        </CardTitle>
      </CardHeader>
    </Card>
  );
}
