"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CircleCheck, Loader2, Phone, Send } from "lucide-react";
import { adClickFromQuery } from "@/lib/ad-click";
import { enquiryContactKeys, repeatEnquiryMessage } from "@/lib/enquiry-contact";
import { openThankYouPage, trackContact, trackLead } from "@/lib/track";
import { useSiteContact } from "./SiteContact";
import { FormTrust } from "./FormTrust";

type Variant = "dark" | "red" | "light";

const labelCls: Record<Variant, string> = {
  dark: "text-white",
  red: "text-white",
  light: "text-ink-900",
};

// Requests sent from this browser in the last day, kept as hashes of the phone number and email, so
// a repeat is answered at once without creating another lead. The server checks every request too.
const SENT_KEY = "jis-enquiries-sent";
const SENT_MS = 24 * 60 * 60_000;
type Sent = { h: string; t: number };

async function contactHashes(data: Record<string, FormDataEntryValue>) {
  const keys = enquiryContactKeys({ phone: String(data.phone || ""), email: String(data.email || "") });
  if (!keys.length || !globalThis.crypto?.subtle) return [];
  return Promise.all(
    keys.map(async (key) => {
      const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`jis-enquiry:${key}`));
      return Array.from(new Uint8Array(hash).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
    }),
  );
}

function sentRecently(): Sent[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(SENT_KEY) || "[]");
    const now = Date.now();
    return Array.isArray(list) ? list.filter((e): e is Sent => typeof e?.h === "string" && typeof e?.t === "number" && now - e.t < SENT_MS) : [];
  } catch {
    return [];
  }
}

function rememberSent(hashes: string[]) {
  if (!hashes.length) return;
  try {
    const now = Date.now();
    const kept = sentRecently().filter((e) => !hashes.includes(e.h));
    localStorage.setItem(SENT_KEY, JSON.stringify([...kept, ...hashes.map((h) => ({ h, t: now }))].slice(-20)));
  } catch {
    // Storage can be unavailable (private mode); the server still refuses repeats.
  }
}

/**
 * Existing short form, with an optional six-field business quote mode. On service pages
 * the service is sent silently, so visitors never have to pick it again. One open request per
 * person: a repeat from the same phone number or email gets a notice instead of a second lead.
 */
export function EnquiryForm({
  variant = "light",
  defaultService = "",
  defaultCity = "",
  source = "website",
  businessQuote = false,
  staffLabel = "Staff required",
}: {
  variant?: Variant;
  defaultService?: string;
  defaultCity?: string;
  source?: string;
  businessQuote?: boolean;
  staffLabel?: string;
}) {
  const site = useSiteContact();
  const submitting = useRef(false);
  const submission = useRef<{ payload: string; id: string } | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error" | "duplicate">("idle");
  const [error, setError] = useState("");

  // Coming back from the thank-you page, a browser may show this page from its memory, as it was
  // left (still "Sending…"). Start afresh then: that lead is already sent.
  useEffect(() => {
    const restored = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      submitting.current = false;
      setStatus("idle");
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    submitting.current = true;
    setStatus("loading");
    setError("");
    try {
      const hashes = await contactHashes(data).catch((): string[] => []);
      if (hashes.length && sentRecently().some((e) => hashes.includes(e.h))) {
        submitting.current = false;
        setStatus("duplicate");
        return;
      }
      const payload = { ...data, source, page: window.location.pathname, ...(businessQuote ? { formType: "business-quote" } : {}) };
      const fingerprint = JSON.stringify(payload);
      // Reuse the same ID after a network failure so a saved lead is not duplicated.
      // Editing the form creates a new submission rather than reusing an old payload.
      if (submission.current?.payload !== fingerprint) {
        submission.current = { payload: fingerprint, id: crypto.randomUUID() };
      }
      const res = await fetch("/api/enquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The click IDs of an ad that opened this page. On later pages the server has them in a cookie (proxy.ts).
        body: JSON.stringify({ ...payload, ...adClickFromQuery(window.location.search), submissionId: submission.current.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 409 && json.duplicate === true) {
        // Their earlier request is still open: no new lead, so no thank-you page or conversion either.
        rememberSent(hashes);
        submission.current = null;
        submitting.current = false;
        setStatus("duplicate");
        return;
      }
      if (!res.ok || json.ok !== true) throw new Error(json.error || "Something went wrong. Please call us instead.");
      // The server has saved the lead. Send generate_lead once and let its tags finish, then open the
      // thank-you page as a new page load, where the conversion tags fire. The button stays on
      // "Sending…" meanwhile, and submitting stays set, so this lead cannot be sent or counted twice.
      rememberSent(hashes);
      submission.current = null;
      await trackLead(source, { service: String(data.service || ""), city: String(data.city || "") });
      form.reset();
      openThankYouPage();
    } catch (err) {
      submitting.current = false;
      setStatus("error");
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  const L = ({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) => (
    <label htmlFor={htmlFor} className={`mb-1.5 block text-sm font-medium ${labelCls[variant]}`}>
      {children}
    </label>
  );
  const id = (n: string) => `${source}-${n}`;

  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" aria-busy={status === "loading"}>
      {businessQuote && (
        <div>
          <L htmlFor={id("company")}>Company name *</L>
          <input id={id("company")} name="company" required maxLength={160} placeholder="Your company" className="field" autoComplete="organization" />
        </div>
      )}
      <div>
        <L htmlFor={id("name")}>{businessQuote ? "Your name *" : "Name *"}</L>
        <input id={id("name")} name="name" required maxLength={80} placeholder="Your name" className="field" autoComplete="name" />
      </div>
      <div>
        <L htmlFor={id("phone")}>Phone *</L>
        <input
          id={id("phone")}
          name="phone"
          type="tel"
          required
          inputMode="tel"
          pattern={String.raw`[0-9+\-\s\(\)]{8,16}`}
          placeholder="+91 98xxxxxxxx"
          className="field"
          autoComplete="tel"
        />
      </div>
      {/* Required for business quotes; optional elsewhere, where it only receives the thank-you email. */}
      <div>
        <L htmlFor={id("email")}>{businessQuote ? "Work email *" : "Email"}</L>
        <input
          id={id("email")}
          name="email"
          type="email"
          required={businessQuote}
          maxLength={200}
          placeholder={businessQuote ? "you@company.com" : "For your confirmation email"}
          className="field"
          autoComplete="email"
        />
      </div>
      <div>
        <L htmlFor={id("city")}>{businessQuote ? "City *" : "City / Location *"}</L>
        <input
          id={id("city")}
          name="city"
          required
          maxLength={80}
          defaultValue={defaultCity}
          placeholder="e.g. Noida Sector 62"
          className="field"
          autoComplete="address-level2"
        />
      </div>
      {businessQuote ? (
        <div>
          <L htmlFor={id("staffRequired")}>{staffLabel} *</L>
          <select id={id("staffRequired")} name="staffRequired" required defaultValue="" className="field">
            <option value="" disabled>Select</option>
            {["1-5", "6-10", "11-25", "26-50", "51+"].map((count) => <option key={count} value={count}>{count}</option>)}
          </select>
        </div>
      ) : (
        <div className="sm:col-span-2">
          <L htmlFor={id("message")}>Message</L>
          <textarea
            id={id("message")}
            name="message"
            rows={3}
            maxLength={2000}
            placeholder="Your requirement — number of staff, shifts, start date…"
            className="field resize-y"
          />
        </div>
      )}
      {defaultService && <input type="hidden" name="service" value={defaultService} />}
      {/* Honeypot: hidden from humans, bots fill it */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor={id("website")}>Website</label>
        <input id={id("website")} name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="flex flex-col items-start gap-3 sm:col-span-2">
        {status === "error" && (
          <p role="alert" className={`text-sm font-medium ${variant === "light" ? "text-brand-700" : "text-white"}`}>
            {error}
          </p>
        )}
        {status === "duplicate" && (
          <p
            role="alert"
            className={`flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm font-medium ${variant === "light" ? "bg-ink-50 text-ink-900" : "bg-white/10 text-white"}`}
          >
            <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {repeatEnquiryMessage(site.phone)}
          </p>
        )}
        <div className="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap">
          <button type="submit" disabled={status === "loading"} className={variant === "red" ? "btn-dark" : "btn-primary"}>
            {status === "loading" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {status === "loading" ? "Sending…" : "Get a free quote"}
          </button>
          <a
            href={site.phoneHref}
            onClick={() => trackContact("call", defaultService || "General enquiry", source)}
            aria-label={`Call Now: ${site.phone}`}
            className={variant === "light" ? "btn border border-ink-100 text-ink-900 hover:border-ink-900" : "btn-ghost"}
          >
            <Phone className="h-4 w-4" aria-hidden="true" /> Call Now
          </a>
        </div>
        <FormTrust light={variant !== "light"} />
      </div>
    </form>
  );
}
