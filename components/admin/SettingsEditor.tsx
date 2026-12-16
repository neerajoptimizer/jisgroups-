"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CircleAlert, CircleCheck, ExternalLink, Loader2, RefreshCw, Save, Undo2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { checkSection, SECTIONS, sectionById, settingsImages, type ImageField, type Problem, type Section, type SectionId, type Settings } from "@/lib/settings-schema";
import { ApiError, encodeImages, prepareImage, type PendingImage, type SettingsFile, type StorageMode } from "./client";
import { useAdmin, useUnsavedChanges } from "./context";
import { FieldControl, fieldDomId, PageHeader, UploadContext } from "./fields";
import { Spinner } from "./AdminApp";

/** Where each section shows up on the website, for a quick check after saving. */
const ON_SITE: Partial<Record<SectionId, string>> = {
  business: "/",
  contact: "/contact",
  registrations: "/about",
  highlights: "/",
  testimonials: "/",
  clients: "/clients",
  gallery: "/gallery",
  banners: "/gallery",
};

/** Format errors can be edited here; broken containers need restoring before forms can read them. */
export function settingsShapeError(file: SettingsFile, storage?: StorageMode): string | null {
  const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
  const invalid = () => `The saved settings have a missing or invalid section${file.problem ? ` (${file.problem.section}: ${file.problem.message})` : ""}. Restore the structure of content/settings.json in the ${storage === "local" ? "local workspace" : "repository"}, then try again.`;
  if (!record(file.settings)) return invalid();
  for (const section of SECTIONS) {
    const value: unknown = file.settings[section.id];
    if (!record(value)) return invalid();
    for (const field of section.fields) {
      if (field.type !== "list" && field.type !== "strings" && field.type !== "days") continue;
      const items = value[field.key];
      if (!Array.isArray(items)) return invalid();
      if (field.type === "list" ? items.some((item) => !record(item)) : items.some((item) => typeof item !== "string")) return invalid();
    }
  }
  return null;
}

export function SettingsEditor({ sectionId }: { sectionId: SectionId }) {
  const { settings, storage } = useAdmin();
  const section = sectionById(sectionId)!;
  const loadSettings = settings.load;
  useEffect(() => loadSettings(), [loadSettings]);
  if (!settings.file) return settings.error ? <LoadError message={settings.error} retry={() => settings.load(true)} /> : <Spinner label="Loading settings…" />;
  const shapeError = settingsShapeError(settings.file, storage);
  if (shapeError) return <LoadError message={shapeError} retry={() => settings.load(true)} />;
  return (
    <>
      {settings.error && <LoadError message={settings.error} retry={() => settings.load(true)} />}
      <SectionForm section={section} file={settings.file} />
    </>
  );
}

export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <Alert variant="destructive" className="mx-auto mt-10 max-w-xl">
      <CircleAlert />
      <AlertTitle>Could not load the settings</AlertTitle>
      <AlertDescription>
        <p>{message}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={retry}>
          <RefreshCw /> Try again
        </Button>
      </AlertDescription>
    </Alert>
  );
}

/** Scrolls to the field a problem points at (or its nearest parent). */
export function revealProblem(problem: Problem) {
  for (let n = problem.path.length; n >= 0; n--) {
    const el = document.getElementById(fieldDomId(problem.path.slice(0, n)));
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      (el.matches("input, textarea") ? el : el.querySelector<HTMLElement>("input, textarea, button"))?.focus({ preventScroll: true });
      return;
    }
  }
}

function SectionForm({ section, file }: { section: Section; file: SettingsFile }) {
  const { settings, sessionExpired, navigate, storage } = useAdmin();
  const initial = file.settings[section.id] as unknown as Record<string, unknown>;
  const [draft, setDraft] = useState<Record<string, unknown>>(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const [problem, setProblem] = useState<Problem | null>(file.problem?.section === section.id ? file.problem : null);
  const [error, setError] = useState<{ message: string; conflict?: boolean; elsewhere?: SectionId } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const pending = useRef(new Map<string, PendingImage>());
  const reloadRequested = useRef(false);
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const dirty = JSON.stringify(draft) !== saved;
  useUnsavedChanges(dirty);

  // A newer copy of the settings arrived (after "Reload"): show it if this section changed.
  useEffect(() => {
    const value = file.settings[section.id] as unknown as Record<string, unknown>;
    const text = JSON.stringify(value);
    if (text !== savedRef.current || reloadRequested.current) {
      setDraft(value);
      setSaved(text);
      setProblem(null);
      reloadRequested.current = false;
    }
  }, [file, section.id]);

  const uploader = useMemo(
    () => ({
      busy: uploading,
      upload: async (f: File, field: ImageField, name: string) => {
        setUploading(true);
        setError(null);
        try {
          const img = await prepareImage(f, { dir: field.dir, name, maxWidth: field.width });
          pending.current.set(img.path, img);
          return img.path;
        } catch (e) {
          setError({ message: e instanceof Error ? e.message : "This image could not be added." });
          return null;
        } finally {
          setUploading(false);
        }
      },
    }),
    [uploading],
  );

  async function save() {
    if (busy || uploading) return;
    setError(null);
    setNotice("");
    const checked = checkSection(section, draft);
    if ("problem" in checked) {
      setProblem(checked.problem);
      revealProblem(checked.problem);
      return;
    }
    setProblem(null);
    const next = { ...settings.file!.settings, [section.id]: checked.value } as Settings;
    setBusy(true);
    try {
      const used = new Set(settingsImages(next));
      const images = await encodeImages(pending.current, (p) => used.has(p));
      const r = await settings.save(next, images);
      images.forEach((i) => pending.current.delete(i.path));
      const value = r.settings[section.id] as unknown as Record<string, unknown>;
      setDraft(value);
      setSaved(JSON.stringify(value));
      setNotice(r.unchanged ? "Nothing changed, so no files were updated." : storage === "local" ? "Saved locally. Refresh the local site to review your changes. Production is unchanged." : "Saved. The website updates in a few minutes.");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        sessionExpired();
        setError({ message: "Your session ended. Sign in again, then save once more — your changes are still here." });
      } else if (e instanceof ApiError && e.problem) {
        if (e.problem.section === section.id) {
          setProblem(e.problem);
          revealProblem(e.problem);
        }
        setError({ message: e.message, elsewhere: e.problem.section !== section.id ? e.problem.section : undefined });
      } else {
        setError({ message: e instanceof Error ? e.message : "Could not save.", conflict: e instanceof ApiError && e.status === 409 });
      }
    } finally {
      setBusy(false);
    }
  }

  function discard() {
    if (!confirm("Discard your unsaved changes on this page?")) return;
    setDraft(JSON.parse(saved));
    setProblem(null);
    setError(null);
  }

  const onSite = ON_SITE[section.id];
  return (
    <UploadContext.Provider value={uploader}>
      <PageHeader
        title={section.title}
        description={section.description}
        status={dirty ? <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-900">Unsaved changes</Badge> : null}
        actions={
          <>
            {onSite && (
              <Button variant="ghost" size="sm" asChild>
                <a href={onSite} target="_blank" rel="noopener noreferrer">
                  <ExternalLink /> View
                </a>
              </Button>
            )}
            {dirty && (
              <Button variant="outline" size="sm" onClick={discard} disabled={busy}>
                <Undo2 /> Discard
              </Button>
            )}
            <Button size="sm" onClick={save} disabled={busy || uploading || !dirty}>
              {busy ? <Loader2 className="animate-spin" /> : <Save />} {storage === "local" ? "Save locally" : "Save & publish"}
            </Button>
          </>
        }
      />

      <div className="grid gap-4">
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>{error.message}</AlertTitle>
            {(error.conflict || error.elsewhere) && (
              <AlertDescription>
                {error.conflict && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    onClick={() => {
                      if (dirty && !confirm("Reload the latest settings? Your unsaved changes on this page will be replaced.")) return;
                      setError(null);
                      reloadRequested.current = true;
                      settings.load(true);
                    }}
                  >
                    <RefreshCw /> Reload latest
                  </Button>
                )}
                {error.elsewhere && (
                  <Button variant="outline" size="sm" className="mt-2" onClick={() => navigate({ page: "settings", section: error.elsewhere! })}>
                    Fix it on “{sectionById(error.elsewhere)!.title}”
                  </Button>
                )}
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

        <Card>
          <CardContent className="grid gap-6 sm:grid-cols-2">
            <fieldset disabled={busy} aria-busy={busy} className="contents">
              {section.fields.map((field) => (
                <FieldControl
                  key={field.key}
                  field={field}
                  value={draft[field.key]}
                  path={[field.key]}
                  problem={problem}
                  nameHint={section.id === "seo" ? "share-image" : undefined}
                  onChange={(v) => {
                    if (!busy) setDraft((d) => ({ ...d, [field.key]: v }));
                  }}
                />
              ))}
            </fieldset>
          </CardContent>
        </Card>

        {section.id === "contact" && <ContactPreview draft={draft} />}
      </div>
    </UploadContext.Provider>
  );
}

/** The map and links exactly as visitors will use them. */
function ContactPreview({ draft }: { draft: Record<string, unknown> }) {
  const { storage } = useAdmin();
  const embed = typeof draft.mapEmbed === "string" && /^https:\/\/(?:www\.google\.com|maps\.google\.com)\/maps(?:\/embed)?\?\S+$/.test(draft.mapEmbed) ? draft.mapEmbed : "";
  const wa = typeof draft.whatsapp === "string" ? draft.whatsapp.replace(/[^\d]/g, "") : "";
  return (
    <Card>
      <CardContent className="grid gap-4 md:grid-cols-[2fr_1fr]">
        <div className="overflow-hidden rounded-lg border bg-muted">
          {embed ? (
            <iframe title="Map preview" src={embed} className="aspect-video w-full" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
          ) : (
            <p className="flex aspect-video items-center justify-center p-6 text-center text-sm text-muted-foreground">Enter a valid Google Maps embed link to preview the map.</p>
          )}
        </div>
        <div className="grid content-start gap-2 text-sm">
          <p className="font-medium">Test the links</p>
          {typeof draft.mapLink === "string" && draft.mapLink.startsWith("https://") && (
            <Button variant="outline" size="sm" asChild className="justify-start">
              <a href={draft.mapLink} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> Open directions
              </a>
            </Button>
          )}
          {wa.length >= 10 && (
            <Button variant="outline" size="sm" asChild className="justify-start">
              <a href={`https://wa.me/${wa.length === 10 ? `91${wa}` : wa}`} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> Open WhatsApp chat
              </a>
            </Button>
          )}
          <p className="text-xs text-muted-foreground">{storage === "local" ? "Contact changes are saved to the local website for review." : "Changes to phone numbers and the address also update the business details Google shows for JIS."}</p>
        </div>
      </CardContent>
    </Card>
  );
}
