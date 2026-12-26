"use client";

import { createContext, useContext, useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Images, Loader2, Plus, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DAY_NAMES, DAYS, type Field, type ImageField, type ListField, type Problem, type StringsField, type TextField } from "@/lib/settings-schema";
import { imageSrc, pickImage } from "./client";
import { useAdmin } from "./context";

export type Path = (string | number)[];
const samePath = (a: Path, b: Path) => a.length === b.length && a.every((x, i) => String(x) === String(b[i]));
/** DOM id for a field, so a failed save can scroll to it. */
export const fieldDomId = (path: Path) => `field-${path.join("-")}`;

// ---------------------------------------------------------------------------------------------
// Page header with the page's actions (sticky under the top bar)
// ---------------------------------------------------------------------------------------------

export function PageHeader({ title, description, actions, status }: { title: string; description?: ReactNode; actions?: ReactNode; status?: ReactNode }) {
  return (
    <div className="sticky top-14 z-20 -mx-3 -mt-4 mb-4 border-b bg-background/95 px-3 py-2 sm:-mx-4 sm:mt-0 sm:mb-6 sm:px-4 sm:py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:-mx-6 md:px-6 lg:-mx-8 lg:px-8">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-36">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-lg font-bold tracking-tight sm:text-xl">{title}</h1>
            {status}
          </div>
          {description && <p className="mt-0.5 text-sm text-muted-foreground max-sm:hidden">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// SEO helpers
// ---------------------------------------------------------------------------------------------

/** Character count with a hint about how search results show it. */
export function SeoCounter({ length, range: [min, max] }: { length: number; range: [number, number] }) {
  const tone = length === 0 ? "text-muted-foreground" : length < min || length > max ? "text-amber-700" : "text-green-700";
  const hint = length === 0 ? "" : length < min ? " · a little short" : length > max ? " · may be cut off in Google" : " · good length";
  return (
    <span className={`text-xs tabular-nums ${tone}`}>
      {length} characters{hint}
    </span>
  );
}

/** How a page may look in Google results. */
export function SerpPreview({ url, title, description }: { url: string; title: string; description: string }) {
  const { siteUrl, settings } = useAdmin();
  const u = new URL(url, siteUrl);
  const crumbs = [u.host, ...u.pathname.split("/").filter(Boolean)].join(" › ");
  return (
    <div className="rounded-lg border bg-white p-4 font-[arial,sans-serif]" aria-label="Google search result preview">
      <div className="flex items-center gap-3">
        <span className="flex size-7 items-center justify-center rounded-full border bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.png" alt="" width={18} height={18} />
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-sm text-[#202124]">{settings.file?.settings?.business?.name || "JIS Group"}</span>
          <span className="block truncate text-xs text-[#4d5156]">{crumbs}</span>
        </span>
      </div>
      <p className="mt-2 line-clamp-1 max-w-[600px] text-xl leading-snug text-[#1a0dab]">{title || "Page title"}</p>
      <p className="mt-1 line-clamp-2 max-w-[600px] text-sm leading-relaxed text-[#4d5156]">{description || "The page description appears here."}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Image uploads (provided by the page that saves them)
// ---------------------------------------------------------------------------------------------

type Uploader = { upload: (file: File, field: ImageField, name: string) => Promise<string | null>; busy: boolean };
export const UploadContext = createContext<Uploader | null>(null);

// ---------------------------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------------------------

type ControlProps<F extends Field = Field> = {
  field: F;
  value: unknown;
  onChange: (v: unknown) => void;
  path: Path;
  problem: Problem | null;
  /** For uploads: a name for the file, e.g. the client's name. */
  nameHint?: string;
};

function errorFor(problem: Problem | null, path: Path) {
  if (!problem) return "";
  // A problem inside a strings list (e.g. one bad email) belongs to the list field.
  return samePath(problem.path, path) || (problem.path.length === path.length + 1 && samePath(problem.path.slice(0, -1), path) && typeof problem.path.at(-1) === "number")
    ? problem.message
    : "";
}

export function FieldControl(props: ControlProps) {
  const { field, path, problem } = props;
  const error = errorFor(problem, path);
  const id = fieldDomId(path);
  let control: ReactNode;
  switch (field.type) {
    case "list":
      return <ListControl {...(props as ControlProps<ListField>)} />;
    case "strings":
      control = <StringsControl {...(props as ControlProps<StringsField>)} id={id} invalid={!!error} />;
      break;
    case "days":
      control = (
        <div id={id} className="flex flex-wrap gap-2" role="group" aria-label={field.label}>
          {DAYS.map((d) => {
            const on = Array.isArray(props.value) && props.value.includes(d);
            return (
              <label key={d} className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${on ? "border-primary/40 bg-primary/5" : ""}`}>
                <Checkbox
                  checked={on}
                  onCheckedChange={(c) => {
                    const set = new Set(Array.isArray(props.value) ? (props.value as string[]) : []);
                    if (c) set.add(d);
                    else set.delete(d);
                    props.onChange(DAYS.filter((x) => set.has(x)));
                  }}
                />
                {DAY_NAMES[d].slice(0, 3)}
              </label>
            );
          })}
        </div>
      );
      break;
    case "number":
      control = (
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          min={field.min}
          max={field.max}
          step={field.step}
          value={props.value === "" || props.value === undefined ? "" : String(props.value)}
          onChange={(e) => props.onChange(e.target.value === "" ? "" : Number(e.target.value))}
          aria-invalid={!!error}
        />
      );
      break;
    case "image":
      control = <ImageControl {...(props as ControlProps<ImageField>)} id={id} />;
      break;
    default:
      control = <TextControl {...(props as ControlProps<TextField>)} id={id} invalid={!!error} />;
  }
  const counter = field.type !== "image" && "seo" in field && field.seo ? <SeoCounter length={String(props.value ?? "").length} range={field.seo} /> : null;
  return (
    <div className={`grid content-start gap-2 ${field.half ? "" : "sm:col-span-2"}`}>
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={field.type === "days" ? undefined : id}>
          {field.label}
          {field.optional && <span className="font-normal text-muted-foreground"> (optional)</span>}
        </Label>
        {counter}
      </div>
      {control}
      {error ? (
        <p className="text-sm font-medium text-destructive">{error}</p>
      ) : (
        field.help && <p className="text-xs text-muted-foreground">{field.help}</p>
      )}
    </div>
  );
}

function TextControl({ field, value, onChange, id, invalid }: ControlProps<TextField> & { id: string; invalid: boolean }) {
  const common = {
    id,
    value: typeof value === "string" ? value : "",
    maxLength: field.max,
    placeholder: field.placeholder,
    "aria-invalid": invalid,
  };
  if (field.type === "textarea") return <Textarea {...common} rows={field.rows ?? 3} onChange={(e) => onChange(e.target.value)} />;
  const type = field.type === "text" ? "text" : field.type;
  return (
    <Input
      {...common}
      type={type}
      inputMode={field.type === "tel" ? "tel" : undefined}
      autoComplete="off"
      spellCheck={field.type === "text"}
      onChange={(e) => onChange(field.type === "url" || field.type === "email" ? e.target.value.trim() : e.target.value)}
    />
  );
}

function StringsControl({ field, value, onChange, id, invalid }: ControlProps<StringsField> & { id: string; invalid: boolean }) {
  const list = Array.isArray(value) ? (value as string[]) : [];
  const [text, setText] = useState("");
  const add = () => {
    const entries = text
      .split(/[,\n]/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (!entries.length) return;
    onChange([...new Set([...list, ...entries])].slice(0, field.maxItems));
    setText("");
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add();
    } else if (e.key === "Backspace" && !text && list.length) onChange(list.slice(0, -1));
  };
  return (
    <div className={`flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border bg-transparent px-2 py-1.5 shadow-xs focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 ${invalid ? "border-destructive" : "border-input"}`}>
      {list.map((item, i) => (
        <span key={item} className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-sm">
          <span className="truncate">{item}</span>
          {i === 0 && field.item === "email" && list.length > 1 && <span className="text-xs text-muted-foreground">main</span>}
          <button type="button" onClick={() => onChange(list.filter((x) => x !== item))} className="rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground" aria-label={`Remove ${item}`}>
            <X className="size-3" />
          </button>
        </span>
      ))}
      {list.length < field.maxItems && (
        <input
          id={id}
          type={field.item === "email" ? "email" : "text"}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          onBlur={add}
          maxLength={field.itemMax * 4}
          placeholder={list.length ? "Add another…" : field.item === "email" ? "name@example.com — press Enter to add" : "Type and press Enter to add"}
          className="min-w-40 flex-1 bg-transparent py-0.5 text-sm outline-none placeholder:text-muted-foreground"
          aria-label={field.label}
        />
      )}
    </div>
  );
}

function ImageControl({ field, value, onChange, id, nameHint }: ControlProps<ImageField> & { id: string }) {
  const uploader = useContext(UploadContext);
  const { library } = useAdmin();
  const [browsing, setBrowsing] = useState(false);
  const [folder, setFolder] = useState<string>(field.dir);
  const src = typeof value === "string" ? value : "";
  const folders = Object.keys(library).filter((k) => library[k].length);
  const wide = field.width >= 1000;
  return (
    <div id={id} className="grid gap-3">
      <div className={`flex gap-3 ${wide ? "flex-col" : "items-center"}`}>
        <div
          className={`relative shrink-0 overflow-hidden rounded-md border bg-muted ${wide ? "w-full max-w-md" : "w-28"}`}
          style={{ aspectRatio: field.aspect || "4/3" }}
        >
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageSrc(src)} alt="" className={`size-full ${field.dir === "clients" ? "object-contain p-2" : "object-cover"}`} />
          ) : (
            <span className="flex size-full items-center justify-center text-xs text-muted-foreground">No image</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!uploader || uploader.busy}
            onClick={() =>
              pickImage(async (file) => {
                const path = await uploader?.upload(file, field, nameHint || file.name);
                if (path) onChange(path);
              })
            }
          >
            {uploader?.busy ? <Loader2 className="animate-spin" /> : <Upload />} Upload
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setBrowsing((v) => !v)} aria-expanded={browsing}>
            <Images /> {browsing ? "Close" : "From website"}
          </Button>
          {field.optional && src && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")}>
              <X /> Remove
            </Button>
          )}
        </div>
      </div>
      {browsing && (
        <div className="rounded-md border p-3">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {folders.map((f) => (
              <Button key={f} type="button" size="xs" variant={folder === f ? "default" : "outline"} onClick={() => setFolder(f)} className="capitalize">
                {f}
              </Button>
            ))}
          </div>
          <ul className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4 lg:grid-cols-6">
            {(library[folder] || []).map((img) => (
              <li key={img}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(img);
                    setBrowsing(false);
                  }}
                  className={`block w-full overflow-hidden rounded-md border bg-muted ring-2 ring-offset-1 ${src === img ? "ring-primary" : "ring-transparent hover:ring-ring"}`}
                  title={img.split("/").pop()}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img} alt="" loading="lazy" className={`aspect-[4/3] w-full ${folder === "clients" ? "object-contain p-1" : "object-cover"}`} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const blankItem = (field: ListField) => Object.fromEntries(field.fields.map((f) => [f.key, ""]));

function ListControl({ field, value, onChange, path, problem }: ControlProps<ListField>) {
  const items = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
  const listError = problem && samePath(problem.path, path) ? problem.message : "";
  const headingId = useId();
  const compact = field.fields.length <= 2 && field.fields.some((f) => f.type === "image");
  const set = (next: Record<string, unknown>[]) => onChange(next);
  const move = (i: number, d: number) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    set(next);
  };
  const titleOf = (item: Record<string, unknown>, i: number) => String(item[field.title] || "").trim() || `New ${field.noun}`;

  return (
    <section aria-labelledby={headingId} className="grid gap-3 sm:col-span-2" id={fieldDomId(path)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={headingId} className="text-sm font-semibold">
          {field.label} <span className="font-normal text-muted-foreground">({items.length})</span>
        </h2>
        {field.help && <p className="text-xs text-muted-foreground">{field.help}</p>}
      </div>
      {listError && <p className="text-sm font-medium text-destructive">{listError}</p>}
      <ol className={compact ? "grid gap-3 lg:grid-cols-2 xl:grid-cols-3" : "grid gap-3"}>
        {items.map((item, i) => {
          const itemProblem = problem && problem.path.length > path.length && samePath(problem.path.slice(0, path.length + 1), [...path, i]);
          return (
            <li key={i} className={`rounded-lg border bg-card p-4 ${itemProblem ? "border-destructive/60" : ""}`}>
              <div className="mb-3 flex items-center gap-2">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{titleOf(item, i)}</span>
                <Button type="button" variant="ghost" size="icon-xs" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${titleOf(item, i)} up`}>
                  <ArrowUp />
                </Button>
                <Button type="button" variant="ghost" size="icon-xs" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${titleOf(item, i)} down`}>
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  disabled={items.length <= field.minItems}
                  onClick={() => set(items.filter((_, j) => j !== i))}
                  aria-label={`Remove ${titleOf(item, i)}`}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 />
                </Button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {field.fields.map((sub) => (
                  <FieldControl
                    key={sub.key}
                    field={compact ? { ...sub, half: false } : sub}
                    value={item[sub.key]}
                    path={[...path, i, sub.key]}
                    problem={problem}
                    nameHint={String(item[field.title] || "") || undefined}
                    onChange={(v) => set(items.map((x, j) => (j === i ? { ...x, [sub.key]: v } : x)))}
                  />
                ))}
              </div>
            </li>
          );
        })}
      </ol>
      {items.length < field.maxItems && (
        <div>
          <Button type="button" variant="outline" size="sm" onClick={() => set([...items, blankItem(field)])}>
            {field.fields.some((f) => f.type === "image") ? <ImagePlus /> : <Plus />} Add {field.noun}
          </Button>
        </div>
      )}
    </section>
  );
}
