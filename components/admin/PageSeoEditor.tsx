"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, CircleAlert, CircleCheck, ExternalLink, Loader2, Pencil, RefreshCw, RotateCcw, Save, Search, Undo2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { checkSection, sectionById, type Settings } from "@/lib/settings-schema";
import { fullTitle as titleWithName } from "@/lib/site-data";
import { ApiError } from "./client";
import { useAdmin, useUnsavedChanges, type SitePage } from "./context";
import { PageHeader, SeoCounter, SerpPreview } from "./fields";
import { Spinner } from "./AdminApp";
import { LoadError, settingsShapeError } from "./SettingsEditor";

type Override = { title: string; description: string };
type Live = { title: string; description: string; customTitle: boolean; customDescription: boolean } | "loading" | "error";

const section = sectionById("pages")!;

export function PageSeoEditor() {
  const { settings, storage } = useAdmin();
  const loadSettings = settings.load;
  useEffect(() => loadSettings(), [loadSettings]);
  if (!settings.file) return settings.error ? <LoadError message={settings.error} retry={() => settings.load(true)} /> : <Spinner label="Loading settings…" />;
  const shapeError = settingsShapeError(settings.file, storage);
  if (shapeError) return <LoadError message={shapeError} retry={() => settings.load(true)} />;
  return (
    <>
      {settings.error && <LoadError message={settings.error} retry={() => settings.load(true)} />}
      <Editor settingsData={settings.file.settings} />
    </>
  );
}

const toMap = (s: Settings) => Object.fromEntries(s.pages.items.filter((p) => typeof p.path === "string").map((p) => [p.path, {
  title: typeof p.title === "string" ? p.title : "",
  description: typeof p.description === "string" ? p.description : "",
}])) as Record<string, Override>;

function Editor({ settingsData }: { settingsData: Settings }) {
  const { settings, pages, sessionExpired, storage } = useAdmin();
  const local = storage === "local";
  const siteName = typeof settingsData.business.name === "string" ? settingsData.business.name : "Website";
  const savedOverrides = useMemo(() => toMap(settingsData), [settingsData]);
  const [draft, setDraft] = useState<Record<string, Override>>(() => toMap(settingsData));
  const [saved, setSaved] = useState(() => JSON.stringify(toMap(settingsData)));
  const [open, setOpen] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState("");
  const [live, setLive] = useState<Record<string, Live>>({});
  const savedRef = useRef(saved);
  const reloadRequested = useRef(false);
  savedRef.current = saved;

  const clean = (m: Record<string, Override>) => Object.fromEntries(Object.entries(m).filter(([, o]) => o.title.trim() || o.description.trim()));
  const dirty = JSON.stringify(clean(draft)) !== saved;
  useUnsavedChanges(dirty);

  useEffect(() => {
    const text = JSON.stringify(toMap(settingsData));
    if (text !== savedRef.current || reloadRequested.current) {
      setDraft(toMap(settingsData));
      setSaved(text);
      reloadRequested.current = false;
    }
  }, [settingsData]);

  // What the live page shows now (fetched when a page is opened).
  useEffect(() => {
    if (!open || live[open]) return;
    setLive((l) => ({ ...l, [open]: "loading" }));
    fetch(open, { cache: "no-store" })
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then((html) => {
        const doc = new DOMParser().parseFromString(html, "text/html");
        const suffix = ` | ${siteName}`;
        let title = doc.title || "";
        if (open !== "/" && title.endsWith(suffix)) title = title.slice(0, -suffix.length);
        setLive((l) => ({ ...l, [open]: {
          title,
          description: doc.querySelector('meta[name="description"]')?.getAttribute("content") || "",
          customTitle: !!savedOverrides[open]?.title,
          customDescription: !!savedOverrides[open]?.description,
        } }));
      })
      .catch(() => setLive((l) => ({ ...l, [open]: "error" })));
  }, [open, live, siteName, savedOverrides]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = pages.filter((p) => !q || p.name.toLowerCase().includes(q) || p.path.includes(q));
    return [...new Set(list.map((p) => p.group))].map((g) => ({ group: g, pages: list.filter((p) => p.group === g) }));
  }, [pages, query]);

  const custom = Object.keys(clean(draft)).length;
  const set = (path: string, patch: Partial<Override>) => {
    if (!busy) setDraft((d) => ({ ...d, [path]: { ...(d[path] ?? { title: "", description: "" }), ...patch } }));
  };
  const fullTitle = (path: string, t: string) => (path === "/" || !t ? t : titleWithName(t, siteName));

  async function save() {
    if (busy) return;
    setError("");
    setConflict(false);
    setNotice("");
    const order = new Map(pages.map((p, i) => [p.path, i]));
    const items = Object.entries(clean(draft))
      .map(([path, o]) => ({ path, title: o.title.trim(), description: o.description.trim() }))
      .sort((a, b) => (order.get(a.path) ?? 1e9) - (order.get(b.path) ?? 1e9));
    const checked = checkSection(section, { items });
    if ("problem" in checked) {
      const bad = items[Number(checked.problem.path[1])];
      if (bad) setOpen(bad.path);
      return setError(`${bad ? `${pages.find((p) => p.path === bad.path)?.name || bad.path}: ` : ""}${checked.problem.message}`);
    }
    setBusy(true);
    try {
      const r = await settings.save({ ...settings.file!.settings, pages: checked.value as Settings["pages"] }, []);
      const map = toMap(r.settings);
      setDraft(map);
      setSaved(JSON.stringify(map));
      // The website shows a save at once, so read the pages again for the preview.
      setLive({});
      setNotice(r.unchanged ? "Nothing changed, so nothing was saved." : local ? "Saved. Review the metadata on the local site. Production search results are unchanged." : "Saved and live on the website. Google shows the new titles after it crawls the pages again.");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) sessionExpired();
      setConflict(e instanceof ApiError && e.status === 409);
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title={section.title}
        description={section.description}
        status={
          dirty ? (
            <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-900">
              Unsaved changes
            </Badge>
          ) : (
            <Badge variant="secondary">{custom} customised</Badge>
          )
        }
        actions={
          <>
            {dirty && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  if (!confirm("Discard your unsaved changes on this page?")) return;
                  setDraft(JSON.parse(saved));
                }}
              >
                <Undo2 /> Discard
              </Button>
            )}
            <Button size="sm" onClick={save} disabled={busy || !dirty}>
              {busy ? <Loader2 className="animate-spin" /> : <Save />} {local ? "Save locally" : "Save & publish"}
            </Button>
          </>
        }
      />

      <div className="grid gap-4">
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>{error}</AlertTitle>
            {conflict && (
              <AlertDescription>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2"
                  onClick={() => {
                    if (dirty && !confirm("Reload the latest settings? Your unsaved changes on this page will be replaced.")) return;
                    setError("");
                    setConflict(false);
                    reloadRequested.current = true;
                    settings.load(true);
                  }}
                >
                  <RefreshCw /> Reload latest
                </Button>
              </AlertDescription>
            )}
          </Alert>
        )}
        {notice && !dirty && (
          <Alert className="border-green-200 bg-green-50 text-green-900">
            <CircleCheck />
            <AlertTitle>{notice}</AlertTitle>
          </Alert>
        )}

        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a page…" className="pl-8" aria-label="Find a page" />
        </div>

        <fieldset disabled={busy} aria-busy={busy} className="contents">
          {groups.map(({ group, pages: list }) => (
            <Card key={group} className="gap-0 py-0">
              <h2 className="border-b px-4 py-3 text-sm font-semibold">
                {group} <span className="font-normal text-muted-foreground">({list.length})</span>
              </h2>
              <ul className="divide-y">
                {list.map((p) => (
                  <PageRow
                    key={p.path}
                    page={p}
                    value={draft[p.path] || { title: "", description: "" }}
                    savedValue={savedOverrides[p.path]}
                    isCustom={!!clean({ x: draft[p.path] || { title: "", description: "" } }).x}
                    open={open === p.path}
                    live={live[p.path]}
                    fullTitle={fullTitle}
                    suffix={` | ${siteName}`}
                    onToggle={() => setOpen((o) => (o === p.path ? null : p.path))}
                    onChange={(patch) => set(p.path, patch)}
                  />
                ))}
              </ul>
            </Card>
          ))}
        </fieldset>
        {!groups.length && <p className="py-10 text-center text-sm text-muted-foreground">No pages match “{query}”.</p>}
      </div>
    </>
  );
}

function PageRow({
  page,
  value,
  savedValue,
  isCustom,
  open,
  live,
  fullTitle,
  suffix,
  onToggle,
  onChange,
}: {
  page: SitePage;
  value: Override;
  savedValue?: Override;
  isCustom: boolean;
  open: boolean;
  live: Live | undefined;
  fullTitle: (path: string, t: string) => string;
  suffix: string;
  onToggle: () => void;
  onChange: (patch: Partial<Override>) => void;
}) {
  const { navigate } = useAdmin();
  const liveData = live && typeof live === "object" ? live : null;
  const resetTitle = !value.title.trim() && (!!savedValue?.title || !!liveData?.customTitle);
  const resetDescription = !value.description.trim() && (!!savedValue?.description || !!liveData?.customDescription);
  const resetPending = resetTitle || resetDescription;
  const shownTitle = value.title.trim() || (resetTitle ? "" : liveData?.title) || "";
  const shownDescription = value.description.trim() || (resetDescription ? "" : liveData?.description) || "";
  const id = `seo-${page.path.replace(/\W+/g, "-")}`;
  return (
    <li>
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={id} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50">
        <ChevronRight className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{page.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{page.path}</span>
        </span>
        {isCustom && <Badge variant="outline" className="border-primary/30 text-primary">Custom</Badge>}
      </button>
      {open && (
        <div id={id} className="grid gap-5 border-t bg-muted/30 px-4 py-5 lg:grid-cols-2">
          <div className="grid content-start gap-4">
            <div className="grid gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <Label htmlFor={`${id}-title`}>Title</Label>
                <SeoCounter length={fullTitle(page.path, shownTitle).length} range={[30, 60]} />
              </div>
              <Input id={`${id}-title`} value={value.title} maxLength={70} placeholder={resetTitle ? "Built-in title will be restored" : liveData?.title || "Uses the built-in title"} onChange={(e) => onChange({ title: e.target.value })} />
              {page.path !== "/" && <p className="text-xs text-muted-foreground">“{suffix}” is added at the end when it is not there.</p>}
            </div>
            <div className="grid gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <Label htmlFor={`${id}-desc`}>Description</Label>
                <SeoCounter length={shownDescription.length} range={[120, 160]} />
              </div>
              <Textarea id={`${id}-desc`} value={value.description} maxLength={200} rows={3} placeholder={resetDescription ? "Built-in description will be restored" : liveData?.description || "Uses the built-in description"} onChange={(e) => onChange({ description: e.target.value.replace(/\n/g, " ") })} />
            </div>
            <div className="flex flex-wrap gap-2">
              {isCustom && (
                <Button type="button" variant="outline" size="sm" onClick={() => onChange({ title: "", description: "" })}>
                  <RotateCcw /> Use built-in text
                </Button>
              )}
              <Button type="button" variant="ghost" size="sm" asChild>
                <a href={page.path} target="_blank" rel="noopener noreferrer">
                  <ExternalLink /> Open page
                </a>
              </Button>
              {/^\/services(?:\/|$)/.test(page.path) && (
                <Button type="button" variant="ghost" size="sm" onClick={() => navigate({ page: "service", path: page.path })}>
                  <Pencil /> Edit page text
                </Button>
              )}
            </div>
          </div>
          <div className="grid content-start gap-2">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Google preview</p>
            {resetPending ? (
              <div className="rounded-lg border border-dashed bg-background p-4 text-sm text-muted-foreground" role="status">
                The built-in {resetTitle && resetDescription ? "title and description" : resetTitle ? "title" : "description"} will be restored when this change is saved. Reload the preview after saving.
              </div>
            ) : live === "loading" ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Reading the live page…
              </p>
            ) : (
              <SerpPreview url={page.path} title={fullTitle(page.path, shownTitle)} description={shownDescription} />
            )}
            {live === "error" && <p className="text-xs text-muted-foreground">The live page could not be read; the preview shows only your text.</p>}
          </div>
        </div>
      )}
    </li>
  );
}
