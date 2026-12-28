"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronRight, CircleAlert, CircleCheck, ExternalLink, Loader2, RefreshCw, Save, Undo2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { cityTemplateTexts } from "@/lib/local";
import { draftSeo, pageFacts, sameTextCheck, seoChecks, type PageDraft } from "@/lib/seo-checks";
import { autoTexts, checkPageContent, formSections, SEO_FIELDS, type PageSection, type SeoText, type Service } from "@/lib/service-content";
import { checkFields, fieldImages, type FieldProblem } from "@/lib/settings-schema";
import { api, ApiError, displayName, timeAgo, type SavedServicePage, type ServicePageFile } from "./client";
import { hashOf, useAdmin, useUnsavedChanges, type Route } from "./context";
import { FieldControl, PageHeader, revealField, SerpPreview, UploadContext, useUploads, type Path } from "./fields";
import { Spinner } from "./AdminApp";
import { SeoBadge } from "./ServicePages";
import { LoadError } from "./SettingsEditor";

/** The editor of one service page: /services, a service, or a service in one city. */
export function ServicePageEditor({ path }: { path: string }) {
  const { sessionExpired } = useAdmin();
  const [file, setFile] = useState<ServicePageFile | null>(null);
  const [error, setError] = useState("");
  // A form keeps its own copy of the text, so each (re)load starts a new one.
  const [loads, setLoads] = useState(0);
  const load = useCallback(() => {
    setError("");
    return api<ServicePageFile>(`/service-page?path=${encodeURIComponent(path)}`)
      .then((loaded) => {
        setFile(loaded);
        setLoads((n) => n + 1);
      })
      .catch((e: ApiError) => {
        if (e.status === 401) sessionExpired();
        setError(e.message);
      });
  }, [path, sessionExpired]);
  useEffect(() => void load(), [load]);

  const failed = error && <LoadError title="Could not load this page" message={error} retry={load} />;
  if (!file) return failed || <Spinner label="Loading the page…" />;
  return (
    <>
      {failed}
      <Editor key={loads} opened={file} reload={load} />
    </>
  );
}

type SeoKey = keyof SeoText;
type Draft = {
  /** Every field of the form. An empty text field shows the original text. */
  content: Record<string, unknown>;
  seo: SeoText;
  /** City pages' own Google titles or descriptions to replace with the service's. */
  replaceCitySeo: SeoKey[];
};
const opening = ({ content, seo }: ServicePageFile): Draft => ({ content, seo, replaceCitySeo: [] });

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What a draft means: the page as it would be saved, and the text its unchanged fields show. */
function resolve(file: ServicePageFile, draft: Draft) {
  const { service, city, builtIn } = file;
  const filled = Object.fromEntries(Object.entries(draft.content).map(([key, value]) => [key, value === "" ? builtIn[key] : value]));
  let originals = builtIn;
  if (service && !city) {
    // Fields without built-in text follow the service's name, search phrase and summary while they are typed.
    const current = { ...service, ...filled } as Service;
    const written: Record<string, unknown> = { ...autoTexts(current), ...cityTemplateTexts(current) };
    originals = Object.fromEntries(Object.entries(builtIn).map(([key, value]) => [key, value === "" ? (written[key] ?? "") : value]));
  }
  const changes = Object.fromEntries(Object.entries(draft.content).filter(([key, value]) => value !== "" && !sameValue(value, originals[key])));
  const content = { ...builtIn, ...changes };
  const auto = draftSeo({ ...file, content });
  const own = (key: SeoKey) => {
    const text = draft.seo[key].trim();
    return text === auto[key] ? "" : text;
  };
  const seo = { title: own("title"), description: own("description") };
  const page: PageDraft = { ...file, content, seo };
  return { originals, changes, seo, autoSeo: auto, facts: pageFacts(page), saves: JSON.stringify([changes, seo, draft.replaceCitySeo]) };
}

/** Where a suggestion can be followed: the first field to look at. */
const FIX: Record<string, Path> = {
  title: ["seo", "title"],
  "phrase-title": ["seo", "title"],
  "same-title": ["seo", "title"],
  description: ["seo", "description"],
  "phrase-description": ["seo", "description"],
  "same-description": ["seo", "description"],
  "phrase-heading": ["heroTitle"],
  "phrase-intro": ["intro", 0],
  words: ["intro"],
  questions: ["faqs"],
};

function Editor({ opened, reload }: { opened: ServicePageFile; reload: () => void }) {
  const { sessionExpired, settings, storage, refreshContent } = useAdmin();
  const [file, setFile] = useState(opened);
  const [draft, setDraft] = useState(() => opening(opened));
  const sections = formSections(file);
  const [open, setOpen] = useState(() => [sections[0].id]);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<{ message: string; conflict?: boolean } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const uploads = useUploads((message) => setError(message ? { message } : null));
  // Messages are above the form, which is long: go to an error when there is one.
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "center" });
  }, [error]);

  const saved = resolve(file, opening(file));
  const now = resolve(file, draft);
  const dirty = now.saves !== saved.saves;
  useUnsavedChanges(dirty);

  const checks = seoChecks(now.facts);
  for (const key of ["title", "description"] as const) {
    // The server compared the saved text with the other pages; a new text is compared after the save.
    const other = file.same[key];
    if (other && now.facts[key] === saved.facts[key]) checks.push(sameTextCheck(key, other));
  }
  const suggestions = checks.filter((c) => !c.ok);

  /** Opens the card with a field and goes to it. */
  function reveal(path: Path) {
    const card = sections.find((s) => s.fields.some((f) => f.key === path[0]));
    if (card) flushSync(() => setOpen((list) => [...new Set([...list, card.id])]));
    revealField(path);
  }

  async function save() {
    if (busy || uploads.busy) return;
    setError(null);
    setNotice("");
    const content = checkPageContent(sections, { ...file.builtIn, ...now.changes });
    const seo = checkFields("Google result", SEO_FIELDS, now.seo);
    const invalid = "problem" in content ? content.problem : "problem" in seo ? { ...seo.problem, path: ["seo", ...seo.problem.path] } : null;
    setProblem(invalid);
    if (invalid) return reveal(invalid.path);
    setBusy(true);
    try {
      const images = await uploads.encode(fieldImages(sections.flatMap((s) => s.fields), now.changes));
      const next = await api<SavedServicePage>("/service-page", { path: file.path, content: now.changes, seo: now.seo, replaceCitySeo: draft.replaceCitySeo, baseSha: file.sha, images });
      uploads.stored(images);
      setFile(next);
      setDraft(opening(next));
      setNotice(
        next.unchanged
          ? "Nothing changed, so nothing was saved."
          : storage === "local"
            ? "Saved. The local site shows your changes now. Production is unchanged."
            : "Saved and live on the website. Google shows new text after it visits the page again, which can take some days.",
      );
      if (!next.unchanged) {
        refreshContent();
        // Titles and descriptions are kept with the settings: an open copy of them is out of date now.
        if (settings.file) settings.load(true);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        sessionExpired();
        setError({ message: "Your session ended. Sign in again, then save once more — your changes are still here." });
      } else if (e instanceof ApiError && e.problem) {
        setProblem(e.problem);
        reveal(e.problem.path);
      } else {
        setError({ message: e instanceof Error ? e.message : "Could not save.", conflict: e instanceof ApiError && e.status === 409 });
      }
    } finally {
      setBusy(false);
    }
  }

  function discard() {
    if (!confirm("Discard your unsaved changes on this page?")) return;
    setDraft(opening(file));
    setProblem(null);
    setError(null);
  }

  const setSeo = (key: SeoKey, text: string) => !busy && setDraft((d) => ({ ...d, seo: { ...d.seo, [key]: text.replace(/\n/g, " ") } }));
  const suffix = ` | ${file.siteName}`;
  return (
    <UploadContext.Provider value={uploads.uploader}>
      <PageHeader
        title={file.name}
        description={`${file.path}${file.updatedAt ? ` · saved ${timeAgo(file.updatedAt)}${file.updatedBy ? ` by ${displayName(file.updatedBy)}` : ""}` : ""}`}
        status={
          <>
            <button type="button" onClick={() => document.getElementById("seo-checks")?.scrollIntoView({ behavior: "smooth", block: "center" })} title="Show the SEO checks" className="rounded-full">
              <SeoBadge suggestions={suggestions.length} />
            </button>
            {dirty ? (
              <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-900">
                Unsaved changes
              </Badge>
            ) : (
              notice && (
                <Badge variant="outline" className="border-green-200 bg-green-50 text-green-800">
                  <CircleCheck /> Saved
                </Badge>
              )
            )}
          </>
        }
        actions={
          <>
            <Button variant="ghost" size="sm" asChild>
              <a href={file.path} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> View
              </a>
            </Button>
            {dirty && (
              <Button variant="outline" size="sm" onClick={discard} disabled={busy}>
                <Undo2 /> Discard
              </Button>
            )}
            <Button size="sm" onClick={save} disabled={busy || uploads.busy || !dirty}>
              {busy ? <Loader2 className="animate-spin" /> : <Save />} {storage === "local" ? "Save locally" : "Save & publish"}
            </Button>
          </>
        }
      />

      <div className="grid gap-4">
        {error && (
          <Alert ref={errorRef} variant="destructive">
            <CircleAlert />
            <AlertTitle>{error.message}</AlertTitle>
            {error.conflict && (
              <AlertDescription>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2"
                  onClick={() => {
                    if (!dirty || confirm("Reload the latest text? Your unsaved changes on this page will be replaced.")) reload();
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
        {problem && !error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>Please fix: {problem.message}</AlertTitle>
          </Alert>
        )}

        <fieldset disabled={busy} aria-busy={busy} className="contents">
          <Card>
            <CardHeader>
              <CardTitle>Google listing</CardTitle>
              <CardDescription>How this page looks in search results. The same text is under Settings → Page titles.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6 lg:grid-cols-2">
              <div className="grid content-start gap-5 sm:grid-cols-2">
                {SEO_FIELDS.map((field) => {
                  const key = field.key as SeoKey;
                  return (
                    <FieldControl
                      key={key}
                      field={{ ...field, label: key === "title" ? "Google title" : "Google description", help: key === "title" ? `“${suffix}” is added at the end when it is not there.` : "A short reason to open this page." }}
                      value={draft.seo[key]}
                      original={now.autoSeo[key]}
                      seoLength={now.facts[key].length}
                      path={["seo", key]}
                      problem={problem}
                      onChange={(v) => setSeo(key, String(v))}
                    />
                  );
                })}
              </div>
              <div className="grid content-start gap-4">
                <SerpPreview url={file.path} title={now.facts.title} description={now.facts.description} />
                <ul id="seo-checks" aria-label="SEO checks" className="grid gap-2">
                  {[...suggestions, ...checks.filter((c) => c.ok)].map((c) => (
                    <li key={c.id} className="flex items-start gap-2 text-sm">
                      {c.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-green-600" /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />}
                      <span className="min-w-0 flex-1">{c.text}</span>
                      {!c.ok && (
                        <Button type="button" variant="link" size="xs" className="h-auto p-0" onClick={() => reveal(FIX[c.id])}>
                          Go to field
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </Card>

          {sections.map((section) => (
            <SectionCard
              key={section.id}
              section={section}
              open={open.includes(section.id)}
              onToggle={() => setOpen((list) => (list.includes(section.id) ? list.filter((id) => id !== section.id) : [...list, section.id]))}
              changed={section.fields.some((f) => f.key in now.changes)}
              problem={problem}
              values={draft.content}
              originals={now.originals}
              nameHint={file.name}
              onChange={(key, value) => !busy && setDraft((d) => ({ ...d, content: { ...d.content, [key]: value } }))}
              after={(key) =>
                (key === "citySeoTitle" || key === "citySeoDescription") && (
                  <OwnCitySeo
                    what={key === "citySeoTitle" ? "title" : "description"}
                    count={file.citySeo[key === "citySeoTitle" ? "title" : "description"]}
                    replace={draft.replaceCitySeo}
                    onChange={(replaceCitySeo) => setDraft((d) => ({ ...d, replaceCitySeo }))}
                  />
                )
              }
            >
              {section.id === "cities" && <CityLinks path={file.path} />}
            </SectionCard>
          ))}
        </fieldset>

        {file.city && file.service && (
          <p className="text-sm text-muted-foreground">
            Staff roles, benefits, process and photo are the same in every city.{" "}
            <PageLink to={{ page: "service", path: `/services/${file.service.slug}` }}>Edit {file.service.name}</PageLink>
          </p>
        )}
        {!file.service && (
          <p className="text-sm text-muted-foreground">
            The service cards and the table show each service&apos;s own name, highlights and summary. <PageLink to={{ page: "services" }}>All service pages</PageLink>
          </p>
        )}
      </div>
    </UploadContext.Provider>
  );
}

function PageLink({ to, children }: { to: Route; children: React.ReactNode }) {
  const { navigate } = useAdmin();
  return (
    <a
      href={hashOf(to)}
      onClick={(e) => {
        e.preventDefault();
        navigate(to);
      }}
      className="font-medium text-primary hover:underline"
    >
      {children}
    </a>
  );
}

/** One part of the page. Closed cards stay in the document, so nothing typed in them is lost. */
function SectionCard({
  section,
  open,
  onToggle,
  changed,
  problem,
  values,
  originals,
  nameHint,
  onChange,
  after,
  children,
}: {
  section: PageSection;
  open: boolean;
  onToggle: () => void;
  changed: boolean;
  problem: FieldProblem | null;
  values: Record<string, unknown>;
  originals: Record<string, unknown>;
  nameHint: string;
  onChange: (key: string, value: unknown) => void;
  /** Shown below a field. */
  after: (key: string) => React.ReactNode;
  children?: React.ReactNode;
}) {
  const id = `section-${section.id}`;
  return (
    <Card className="gap-0 py-0">
      <h2>
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={id} className="flex w-full items-center gap-3 px-6 py-4 text-left hover:bg-muted/50">
          <ChevronRight className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
          <span className="min-w-0 flex-1">
            <span className="block font-heading text-base font-medium">{section.title}</span>
            <span className="block text-sm font-normal text-muted-foreground">{section.description}</span>
          </span>
          {changed && (
            <Badge variant="outline" className="border-primary/30 text-primary">
              Edited
            </Badge>
          )}
        </button>
      </h2>
      <CardContent id={id} hidden={!open} className="border-t py-6">
        <div className="grid gap-6 sm:grid-cols-2">
          {section.fields.map((field) => (
            <FieldWithNote key={field.key} note={after(field.key)}>
              <FieldControl field={field} value={values[field.key]} original={originals[field.key]} path={[field.key]} problem={problem} nameHint={nameHint} onChange={(v) => onChange(field.key, v)} />
            </FieldWithNote>
          ))}
          {children}
        </div>
      </CardContent>
    </Card>
  );
}

const FieldWithNote = ({ note, children }: { note: React.ReactNode; children: React.ReactNode }) => (
  <>
    {children}
    {note}
  </>
);

/** A city page's own title wins over the text for all city pages, so say so where that text is written. */
function OwnCitySeo({ what, count, replace, onChange }: { what: SeoKey; count: number; replace: SeoKey[]; onChange: (replace: SeoKey[]) => void }) {
  if (!count) return null;
  const several = count > 1;
  return (
    <label className="-mt-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 sm:col-span-2">
      <Checkbox className="mt-0.5 bg-white" checked={replace.includes(what)} onCheckedChange={(on) => onChange(on ? [...replace, what] : replace.filter((key) => key !== what))} />
      <span>
        {count} city page{several ? "s have" : " has"} a Google {what} of {several ? "their" : "its"} own and will not show this text. Tick to replace {several ? "them" : "it"} with this text when you save.
      </span>
    </label>
  );
}

function CityLinks({ path }: { path: string }) {
  const { pages, navigate } = useAdmin();
  const cityPages = pages.filter((p) => p.path.startsWith(`${path}/`));
  return (
    <div className="grid gap-3 sm:col-span-2">
      <h3 className="text-sm font-medium">Change one city page</h3>
      <ul className="flex flex-wrap gap-2">
        {cityPages.map((p) => {
          const to: Route = { page: "service", path: p.path };
          return (
            <li key={p.path}>
              <Button variant="outline" size="xs" asChild>
                <a
                  href={hashOf(to)}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(to);
                  }}
                >
                  {p.name.split(" in ").pop()}
                </a>
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
