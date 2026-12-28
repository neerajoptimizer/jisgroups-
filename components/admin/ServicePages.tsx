"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, CircleAlert, ExternalLink, RefreshCw, Search } from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, ApiError, displayName, timeAgo, type ListedServicePage } from "./client";
import { hashOf, useAdmin, type Route } from "./context";
import { PageHeader } from "./fields";
import { Spinner } from "./AdminApp";

export function SeoBadge({ suggestions }: { suggestions: number }) {
  return suggestions ? (
    <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-900">
      {suggestions} SEO suggestion{suggestions === 1 ? "" : "s"}
    </Badge>
  ) : (
    <Badge variant="outline" className="border-green-200 bg-green-50 text-green-800">
      SEO good
    </Badge>
  );
}

const FILTERS = {
  all: { label: "All", match: () => true },
  attention: { label: "SEO suggestions", match: (p: ListedServicePage) => p.suggestions.length > 0 },
  edited: { label: "Edited", match: (p: ListedServicePage) => p.edited },
};
type Filter = keyof typeof FILTERS;

/** Kept while the dashboard is open, so coming back from a page shows the list as it was. */
const remembered: { query: string; filter: Filter; open: string[] } = { query: "", filter: "all", open: [] };

/** /services, the services and their city pages: the way to edit the text of each. */
export function ServicePages() {
  const { sessionExpired } = useAdmin();
  const [pages, setPages] = useState<ListedServicePage[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState(remembered.query);
  const [filter, setFilter] = useState<Filter>(remembered.filter);
  const [open, setOpen] = useState(remembered.open);
  useEffect(() => void Object.assign(remembered, { query, filter, open }), [query, filter, open]);

  const load = useCallback(() => {
    setError("");
    api<{ pages: ListedServicePage[] }>("/service-pages")
      .then((r) => setPages(r.pages))
      .catch((e: ApiError) => {
        if (e.status === 401) sessionExpired();
        setError(e.message);
      });
  }, [sessionExpired]);
  useEffect(load, [load]);

  const { main, services } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = (pages ?? []).filter((p) => FILTERS[filter].match(p) && (!q || `${p.name} ${p.path} ${p.title}`.toLowerCase().includes(q)));
    return {
      main: shown.filter((p) => !p.city),
      services: (pages ?? [])
        .filter((p) => p.service && !p.city)
        .map((p) => ({ slug: p.service, name: p.name, cities: shown.filter((c) => c.city && c.service === p.service) }))
        .filter((s) => s.cities.length),
    };
  }, [pages, query, filter]);
  // While searching or filtering, every match is visible.
  const narrowed = !!query.trim() || filter !== "all";

  return (
    <>
      <PageHeader title="Service pages" description="Change the text, photos and Google listing of your services and their city pages." />
      <div className="grid gap-4">
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle className="flex flex-wrap items-center gap-3">
              {error}
              <Button variant="outline" size="xs" onClick={load}>
                <RefreshCw /> Try again
              </Button>
            </AlertTitle>
          </Alert>
        )}
        {!pages && !error && <Spinner label="Loading service pages…" />}
        {pages && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a service or city…" className="pl-8" aria-label="Find a service page" />
              </div>
              <div className="flex flex-wrap gap-1" role="group" aria-label="Filter service pages">
                {(Object.keys(FILTERS) as Filter[]).map((f) => (
                  <Button key={f} size="sm" variant={filter === f ? "secondary" : "ghost"} onClick={() => setFilter(f)} aria-pressed={filter === f}>
                    {FILTERS[f].label} <span className="font-normal text-muted-foreground tabular-nums">{pages.filter(FILTERS[f].match).length}</span>
                  </Button>
                ))}
              </div>
            </div>

            {main.length > 0 && (
              <Card className="gap-0 py-0">
                <h2 className="border-b px-4 py-3 text-sm font-semibold">
                  Services <span className="font-normal text-muted-foreground">({main.length})</span>
                </h2>
                <PageRows pages={main} explain={filter === "attention"} />
              </Card>
            )}

            {services.map(({ slug, name, cities }) => {
              const expanded = narrowed || open.includes(slug);
              const suggestions = cities.filter((c) => c.suggestions.length).length;
              const edited = cities.filter((c) => c.edited).length;
              return (
                <Card key={slug} className="gap-0 py-0">
                  <h2>
                    <button
                      type="button"
                      disabled={narrowed}
                      aria-expanded={expanded}
                      onClick={() => setOpen((list) => (list.includes(slug) ? list.filter((s) => s !== slug) : [...list, slug]))}
                      className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left text-sm font-semibold enabled:hover:bg-muted/50"
                    >
                      <ChevronRight className={`size-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-90" : ""}`} />
                      <span className="min-w-0 flex-1">
                        {name} <span className="font-normal text-muted-foreground">in {cities.length} {cities.length === 1 ? "city" : "cities"}</span>
                      </span>
                      {!narrowed && (edited > 0 || suggestions > 0) && (
                        <span className="text-xs font-normal text-muted-foreground">
                          {[edited && `${edited} edited`, suggestions && `${suggestions} with SEO suggestions`].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </button>
                  </h2>
                  {expanded && (
                    <div className="border-t">
                      <PageRows pages={cities} explain={filter === "attention"} />
                    </div>
                  )}
                </Card>
              );
            })}

            {!main.length && !services.length && (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {query.trim() ? `No service pages match “${query.trim()}”.` : filter === "edited" ? "No page has been edited yet." : "No SEO suggestions. Every service page looks good."}
              </p>
            )}
          </>
        )}
      </div>
    </>
  );
}

function PageRows({ pages, explain }: { pages: ListedServicePage[]; /** Say what could be better, not only how much. */ explain: boolean }) {
  const { navigate } = useAdmin();
  return (
    <ul className="divide-y">
      {pages.map((p) => {
        const to: Route = { page: "service", path: p.path };
        return (
          <li key={p.path} className="relative flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
            <div className="min-w-0 flex-1">
              <a
                href={hashOf(to)}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(to);
                }}
                // The whole row is the link; the button beside it stays above it.
                className="block truncate text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
              >
                {p.name}
              </a>
              <p className="truncate text-xs text-muted-foreground">{p.title}</p>
              {explain && (
                <ul className="mt-1 grid gap-0.5 text-xs text-amber-900">
                  {p.suggestions.map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
              )}
              <span className="mt-1.5 flex flex-wrap gap-1.5 sm:hidden">
                <Badges page={p} />
              </span>
            </div>
            <span className="flex shrink-0 gap-1.5 max-sm:hidden">
              <Badges page={p} />
            </span>
            <span className="w-32 shrink-0 text-right text-xs text-muted-foreground max-lg:hidden" title={p.updatedBy && `Saved by ${displayName(p.updatedBy)}`}>
              {p.updatedAt ? `Saved ${timeAgo(p.updatedAt)}` : ""}
            </span>
            <Button variant="ghost" size="icon-sm" asChild title="View on website" className="relative">
              <a href={p.path} target="_blank" rel="noopener noreferrer" aria-label={`View ${p.name}`}>
                <ExternalLink />
              </a>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

function Badges({ page }: { page: ListedServicePage }) {
  return (
    <>
      {page.edited && (
        <Badge variant="outline" className="border-primary/30 text-primary">
          Edited
        </Badge>
      )}
      <SeoBadge suggestions={page.suggestions.length} />
    </>
  );
}
