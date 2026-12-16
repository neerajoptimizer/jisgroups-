"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Phone, Send } from "lucide-react";
import { site } from "@/lib/site";
import { trackContact, trackLead } from "@/lib/track";
import { FormTrust } from "./TrustBadges";

type Variant = "dark" | "red" | "light";

const labelCls: Record<Variant, string> = {
  dark: "text-white",
  red: "text-white",
  light: "text-ink-900",
};

/**
 * Existing short form, with an optional six-field business quote mode. On service pages
 * the service is sent silently, so visitors never have to pick it again.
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
  const router = useRouter();
  const submitting = useRef(false);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    submitting.current = true;
    setStatus("loading");
    setError("");
    try {
      const res = await fetch("/api/enquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, source, page: window.location.pathname, ...(businessQuote ? { formType: "business-quote" } : {}) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok !== true) throw new Error(json.error || "Something went wrong. Please call us instead.");
      trackLead(source, { service: String(data.service || ""), city: String(data.city || "") });
      form.reset();
      router.push("/thank-you");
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
      {businessQuote && (
        <div>
          <L htmlFor={id("email")}>Work email *</L>
          <input id={id("email")} name="email" type="email" required maxLength={200} placeholder="you@company.com" className="field" autoComplete="email" />
        </div>
      )}
      <div className={businessQuote ? undefined : "sm:col-span-2"}>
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
