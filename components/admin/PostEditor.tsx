"use client";

import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import MDEditor, { commands, insertTextAtPosition, type ICommand } from "@uiw/react-md-editor/nohighlight";
import { ArrowLeft, CircleAlert, CircleCheck, Clock3, ExternalLink, ImagePlus, Images, Loader2, RefreshCw, Upload } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LIMITS, slugify, validatePost, type PostFile } from "@/lib/blog-format";
import { renderMarkdown } from "@/lib/markdown";
import { altFromFile, api, ApiError, displayName, encodeImages, imageSrc, loadPost, pickImage, prepareImage, type PendingImage, type SaveResult } from "./client";
import { useAdmin, useUnsavedChanges } from "./context";
import { PageHeader, SeoCounter, SerpPreview } from "./fields";
import { Spinner } from "./AdminApp";

const pad = (n: number) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const parseTags = (text: string) => [...new Set(text.split(",").map((t) => t.trim()).filter(Boolean))];
const snapshot = (f: PostFile, tags: string) => JSON.stringify({ ...f, tags: parseTags(tags) });
const imageFile = (files?: FileList | null) => Array.from(files || []).find((f) => f.type.startsWith("image/"));

const blank = (user: string): PostFile => ({
  slug: "",
  title: "",
  description: "",
  metaTitle: "",
  metaDescription: "",
  date: today(),
  image: "",
  imageCaption: "",
  tags: [],
  related: [],
  author: displayName(user),
  draft: true,
  body: "",
});

/** Cover photos a writer can pick from the website. */
const COVER_FOLDERS = ["blog", "gallery", "banners"];

export function PostEditor({ slug, onSaved }: { slug?: string; onSaved: (slug: string) => void }) {
  const { user, services, library, navigate, sessionExpired, trackDeploy, deploy, storage, refreshLocalContent } = useAdmin();
  const local = storage === "local";
  const [loading, setLoading] = useState(!!slug);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState<PostFile>(() => blank(user.name));
  const [tagsText, setTagsText] = useState("");
  const [isNew, setIsNew] = useState(!slug);
  const [published, setPublished] = useState(false);
  const [baseSha, setBaseSha] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [saved, setSaved] = useState(() => snapshot(blank(user.name), ""));
  const [busy, setBusy] = useState<"" | "draft" | "publish">("");
  const [error, setError] = useState("");
  const [lastCommit, setLastCommit] = useState("");
  const [draftNotice, setDraftNotice] = useState(false);
  const [localNotice, setLocalNotice] = useState("");
  const [imageBusy, setImageBusy] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [preview, setPreview] = useState<"live" | "edit">("live");

  // Images uploaded in this session that have not been saved yet.
  const pending = useRef(new Map<string, PendingImage>());
  const formRef = useRef(form);
  formRef.current = form;

  const set = (patch: Partial<PostFile>) => setForm((f) => ({ ...f, ...patch }));
  const dirty = snapshot(form, tagsText) !== saved;
  useUnsavedChanges(dirty);

  function load() {
    if (!slug) return;
    setLoading(true);
    setLoadError("");
    loadPost(slug)
      .then(({ post: loaded, sha }) => {
        // Fields added later (meta title, caption…) may be missing from an older API.
        const post: PostFile = { ...blank(user.name), ...loaded };
        const tags = post.tags.join(", ");
        setForm(post);
        setTagsText(tags);
        setBaseSha(sha);
        setPublished(!post.draft);
        setSaved(snapshot(post, tags));
      })
      .catch((e: ApiError) => {
        if (e.status === 401) sessionExpired();
        setLoadError(e.message);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    if (window.innerWidth < 1024) setPreview("edit");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resolveImage = (src: string) => (imageSrc(src) !== src ? imageSrc(src) : undefined);

  async function addImage(file: File) {
    setImageBusy(true);
    setError("");
    try {
      const f = formRef.current;
      const img = await prepareImage(file, { dir: "blog", name: f.slug || slugify(f.title) || "post", maxWidth: 1600 });
      pending.current.set(img.path, img);
      return img;
    } catch (e) {
      setError(e instanceof Error ? e.message : "This image could not be added.");
      return null;
    } finally {
      setImageBusy(false);
    }
  }
  const addImageRef = useRef(addImage);
  addImageRef.current = addImage;

  async function insertIntoEditor(textarea: HTMLTextAreaElement, file: File) {
    const { selectionStart, selectionEnd } = textarea;
    const img = await addImageRef.current(file);
    if (!img) return;
    textarea.focus();
    textarea.setSelectionRange(selectionStart, selectionEnd);
    insertTextAtPosition(textarea, `![${altFromFile(file)}](${img.path})`);
  }

  const toolbar = useMemo<ICommand[]>(() => {
    const uploadImage: ICommand = {
      name: "upload-image",
      keyCommand: "upload-image",
      buttonProps: { "aria-label": "Insert image", title: "Insert image (or paste / drop one into the editor)" },
      icon: <ImagePlus size={13} />,
      execute: (state, textApi) =>
        pickImage(async (file) => {
          const img = await addImageRef.current(file);
          if (img) textApi.replaceSelection(`![${state.selectedText || altFromFile(file)}](${img.path})`);
        }),
    };
    const label = (text: string) => <span className="text-[11px] leading-none font-bold">{text}</span>;
    return [
      { ...commands.heading2, icon: label("H2") },
      { ...commands.heading3, icon: label("H3") },
      commands.divider,
      commands.bold,
      commands.italic,
      commands.strikethrough,
      commands.divider,
      commands.unorderedListCommand,
      commands.orderedListCommand,
      commands.quote,
      commands.divider,
      commands.link,
      uploadImage,
      commands.table,
      commands.hr,
      commands.code,
    ];
  }, []);

  async function save(draft: boolean) {
    if (busy || imageBusy) return;
    const post: PostFile = { ...form, draft, tags: parseTags(tagsText) };
    const problem = validatePost(post);
    if (problem) return setError(problem);
    if (published && draft && !confirm(`Move this post to drafts? It will be removed from the ${local ? "local " : ""}website.`)) return;
    setBusy(draft ? "draft" : "publish");
    setError("");
    setDraftNotice(false);
    setLocalNotice("");
    try {
      const images = await encodeImages(pending.current, (p) => post.image === p || post.body.includes(p));
      const r = await api<SaveResult>("/save", { isNew, baseSha, post, images });
      images.forEach((u) => pending.current.delete(u.path));
      const tags = post.tags.join(", ");
      const changesSite = !draft || published;
      setForm(post);
      setTagsText(tags);
      setSaved(snapshot(post, tags));
      setBaseSha(r.sha);
      setIsNew(false);
      setPublished(!draft);
      onSaved(post.slug);
      if (changesSite && r.commit) {
        setLastCommit(r.commit);
        trackDeploy(r.commit, `“${post.title}”`, draft ? undefined : `/blog/${post.slug}`);
      }
      if (local) {
        setLastCommit("");
        setLocalNotice(draft ? "Draft saved locally. It is hidden from the local blog. Production is unchanged." : "Post saved locally. Open the local site to review it. Production is unchanged.");
        refreshLocalContent();
      }
      setDraftNotice(!local && !changesSite);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        sessionExpired();
        setError("Your session ended. Sign in again, then click save once more — your changes are still here.");
      } else setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy("");
    }
  }

  if (loading) return <Spinner label="Loading post…" />;
  if (loadError)
    return (
      <Alert variant="destructive" className="mx-auto mt-10 max-w-xl">
        <CircleAlert />
        <AlertTitle>{loadError}</AlertTitle>
        <AlertDescription className="mt-2 flex gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate({ page: "posts" })}>
            All posts
          </Button>
          <Button size="sm" onClick={load}>
            <RefreshCw /> Try again
          </Button>
        </AlertDescription>
      </Alert>
    );

  const coverSrc = form.image ? imageSrc(form.image) : "";
  const saving = busy !== "";
  const ourDeploy = !local && deploy && deploy.commit === lastCommit ? deploy : null;
  const library_ = COVER_FOLDERS.flatMap((f) => library[f] || []);

  return (
    <div>
      <PageHeader
        title={isNew ? "New post" : form.title || "Edit post"}
        status={
          <>
            {isNew ? <Badge variant="secondary">New</Badge> : published ? (
              <Badge variant="outline" className="border-green-200 bg-green-50 text-green-800">{local ? "Published locally" : "Published"}</Badge>
            ) : (
              <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800">Draft</Badge>
            )}
            {dirty && <span className="text-xs text-muted-foreground">Unsaved changes</span>}
          </>
        }
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => navigate({ page: "posts" })}>
              <ArrowLeft /> All posts
            </Button>
            {!isNew && published && (
              <Button variant="outline" size="sm" asChild>
                <a href={`/blog/${form.slug}`} target="_blank" rel="noopener noreferrer">
                  <ExternalLink /> View
                </a>
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => save(true)} disabled={saving || imageBusy}>
              {busy === "draft" && <Loader2 className="animate-spin" />}
              {published ? "Move to drafts" : local ? "Save local draft" : "Save draft"}
            </Button>
            <Button size="sm" onClick={() => save(false)} disabled={saving || imageBusy}>
              {busy === "publish" && <Loader2 className="animate-spin" />}
              {local ? published ? "Update locally" : "Publish locally" : published ? "Update" : "Publish"}
            </Button>
          </>
        }
      />

      <div className="mb-6 grid gap-3 empty:hidden">
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>{error}</AlertTitle>
          </Alert>
        )}
        {draftNotice && (
          <Alert>
            <CircleCheck className="text-green-600" />
            <AlertTitle>Draft saved. It is not visible on the website until you publish it.</AlertTitle>
          </Alert>
        )}
        {localNotice && (
          <Alert className="border-green-200 bg-green-50 text-green-900">
            <CircleCheck />
            <AlertTitle>{localNotice}</AlertTitle>
          </Alert>
        )}
        {ourDeploy && <DeployBanner state={ourDeploy.state} slug={form.slug} />}
      </div>

      <fieldset disabled={saving} aria-busy={saving} className="grid min-w-0 gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-4 lg:col-span-8">
          <Input
            value={form.title}
            onChange={(e) => {
              const title = e.target.value;
              set(isNew && !slugEdited ? { title, slug: slugify(title) } : { title });
            }}
            maxLength={LIMITS.title}
            placeholder="Post title"
            aria-label="Title"
            className="h-auto py-3 font-heading text-2xl font-bold md:text-2xl"
          />
          <div data-color-mode="light" className="relative">
            <MDEditor
              value={form.body}
              onChange={(v) => set({ body: v ?? "" })}
              height={640}
              preview={preview}
              commands={toolbar}
              extraCommands={[commands.codeEdit, commands.codeLive, commands.codePreview, commands.divider, commands.fullscreen]}
              visibleDragbar={false}
              components={{
                preview: (source) => <div className="prose-jis px-2 font-sans" dangerouslySetInnerHTML={{ __html: renderMarkdown(source, { resolveImage }) }} />,
              }}
              textareaProps={{
                placeholder: "Write the article here. Start sections with ## Heading — the preview on the right shows how it will look on the website.",
                onPaste: (e: ClipboardEvent<HTMLTextAreaElement>) => {
                  const file = imageFile(e.clipboardData?.files);
                  if (!file) return;
                  e.preventDefault();
                  insertIntoEditor(e.currentTarget, file);
                },
                onDrop: (e: DragEvent<HTMLTextAreaElement>) => {
                  const file = imageFile(e.dataTransfer?.files);
                  if (!file) return;
                  e.preventDefault();
                  insertIntoEditor(e.currentTarget, file);
                },
                onDragOver: (e: DragEvent<HTMLTextAreaElement>) => {
                  if (Array.from(e.dataTransfer.types).includes("Files")) e.preventDefault();
                },
              }}
            />
            {imageBusy && (
              <div className="absolute right-3 bottom-3 inline-flex items-center gap-2 rounded-lg bg-foreground px-3 py-2 text-xs font-medium text-background shadow-lg">
                <Loader2 className="size-3.5 animate-spin" /> Preparing image…
              </div>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Use <code className="rounded bg-muted px-1">## Heading</code> for sections, <code className="rounded bg-muted px-1">**bold**</code>,{" "}
            <code className="rounded bg-muted px-1">- list item</code> and <code className="rounded bg-muted px-1">[text](https://link)</code>. Paste or drag images straight into the editor.
          </p>
        </div>

        <aside className="space-y-4 lg:col-span-4">
          <Panel title="Web address">
            <div className="flex items-center rounded-md border bg-muted/50 text-sm focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
              <span className="pl-3 text-muted-foreground">/blog/</span>
              <input
                value={form.slug}
                disabled={!isNew}
                onChange={(e) => {
                  setSlugEdited(true);
                  set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") });
                }}
                onBlur={() => set({ slug: slugify(form.slug) })}
                aria-label="URL slug"
                className="min-w-0 flex-1 bg-transparent px-1 py-2 outline-none disabled:text-muted-foreground"
              />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">{isNew ? "Made from the title. It cannot be changed after the first save." : "The address is fixed so links to this post keep working."}</p>
          </Panel>

          <Panel title="Summary">
            <Textarea
              value={form.description}
              onChange={(e) => set({ description: e.target.value.replace(/\n/g, " ") })}
              maxLength={LIMITS.description}
              rows={4}
              placeholder="One or two sentences shown on the blog page (and on Google, unless a meta description is set)."
              aria-label="Summary"
            />
            <div className="mt-1 text-right">
              <SeoCounter length={form.description.length} range={[120, 160]} />
            </div>
          </Panel>

          <Panel title="SEO">
            <div className="grid gap-3">
              <div className="grid gap-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <Label htmlFor="post-meta-title">
                    Meta title <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <SeoCounter length={form.metaTitle.length} range={[30, 60]} />
                </div>
                <Input
                  id="post-meta-title"
                  value={form.metaTitle}
                  onChange={(e) => set({ metaTitle: e.target.value })}
                  maxLength={LIMITS.metaTitle}
                  placeholder={form.title || "Uses the post title"}
                />
              </div>
              <div className="grid gap-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <Label htmlFor="post-meta-description">
                    Meta description <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <SeoCounter length={form.metaDescription.length} range={[120, 160]} />
                </div>
                <Textarea
                  id="post-meta-description"
                  value={form.metaDescription}
                  onChange={(e) => set({ metaDescription: e.target.value.replace(/\n/g, " ") })}
                  maxLength={LIMITS.metaDescription}
                  rows={3}
                  placeholder={form.description || "Uses the summary"}
                />
              </div>
              <span className="text-xs text-muted-foreground">Shown on Google and in link previews. Leave empty to use the title and summary.</span>
              <SerpPreview
                url={`/blog/${form.slug || "your-post"}`}
                title={form.metaTitle || form.title ? `${form.metaTitle || form.title} | JIS Group` : ""}
                description={form.metaDescription || form.description}
              />
            </div>
          </Panel>

          <Panel title="Cover image">
            {coverSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={coverSrc} alt="" className="aspect-[16/9] w-full rounded-md object-cover" />
            ) : (
              <div className="flex aspect-[16/9] items-center justify-center rounded-md border-2 border-dashed text-sm text-muted-foreground">No cover image</div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={imageBusy}
                onClick={() =>
                  pickImage(async (file) => {
                    const img = await addImage(file);
                    if (img) set({ image: img.path });
                  })
                }
              >
                <Upload /> Upload
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setShowLibrary((v) => !v)} aria-expanded={showLibrary}>
                <Images /> {showLibrary ? "Hide photos" : "Choose a photo"}
              </Button>
            </div>
            {showLibrary && (
              <ul className="mt-3 grid max-h-64 grid-cols-3 gap-2 overflow-y-auto">
                {library_.map((src) => (
                  <li key={src}>
                    <button
                      type="button"
                      onClick={() => {
                        set({ image: src });
                        setShowLibrary(false);
                      }}
                      className={`block w-full overflow-hidden rounded-md ring-2 ring-offset-1 ${form.image === src ? "ring-primary" : "ring-transparent hover:ring-ring"}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 grid gap-1.5">
              <Label htmlFor="post-image-caption">
                Caption <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="post-image-caption"
                value={form.imageCaption}
                onChange={(e) => set({ imageCaption: e.target.value })}
                maxLength={LIMITS.imageCaption}
                placeholder="Shown under the cover image in the article"
              />
            </div>
          </Panel>

          <Panel title="Details">
            <div className="grid gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="post-date">Date</Label>
                <Input id="post-date" type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="post-author">Author</Label>
                <Input id="post-author" value={form.author} onChange={(e) => set({ author: e.target.value })} maxLength={LIMITS.author} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="post-tags">Tags</Label>
                <Input id="post-tags" value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="Security, Compliance" />
                <span className="text-xs text-muted-foreground">Separate with commas. The first tag is shown on cards.</span>
              </div>
            </div>
          </Panel>

          <Panel title="Related services">
            <ul className="grid gap-2.5">
              {services.map((s) => (
                <li key={s.slug}>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={form.related.includes(s.slug)}
                      onCheckedChange={(c) => set({ related: c ? [...form.related, s.slug] : form.related.filter((r) => r !== s.slug) })}
                    />
                    {s.name}
                  </label>
                </li>
              ))}
            </ul>
          </Panel>
        </aside>
      </fieldset>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function DeployBanner({ state, slug }: { state: "waiting" | "live" | "slow" | "unknown"; slug: string }) {
  if (state === "live")
    return (
      <Alert className="border-green-200 bg-green-50 text-green-900">
        <CircleCheck />
        <AlertTitle className="flex flex-wrap items-center gap-2">
          Saved and live on the website.
          <a href={`/blog/${slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">
            View post <ExternalLink className="size-3.5" />
          </a>
        </AlertTitle>
      </Alert>
    );
  if (state === "waiting")
    return (
      <Alert>
        <Loader2 className="animate-spin text-primary" />
        <AlertTitle>Saved. Updating the website — this usually takes 1–2 minutes. You can keep working or close this page.</AlertTitle>
      </Alert>
    );
  return (
    <Alert className="border-amber-200 bg-amber-50 text-amber-900">
      <Clock3 />
      <AlertTitle>
        {state === "slow" ? "Saved, but the website has not updated after 25 minutes. Check the deployment in GitHub Actions." : "Saved. The website will show it after the next deployment."}
      </AlertTitle>
    </Alert>
  );
}
