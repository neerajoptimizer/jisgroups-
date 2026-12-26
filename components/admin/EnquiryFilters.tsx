"use client";

import { useState, type FormEvent } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type EnquiryFilterValues = { q: string; service: string; from: string; to: string };
export const emptyEnquiryFilters: EnquiryFilterValues = { q: "", service: "", from: "", to: "" };
export const enquirySelectClass = "h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm shadow-xs";

export function EnquiryFilters({ value, onChange, onApply, onClear, services, disabled, hasFilters }: {
  value: EnquiryFilterValues;
  onChange: (value: EnquiryFilterValues) => void;
  onApply: () => void;
  onClear: () => void;
  services: string[];
  disabled: boolean;
  hasFilters: boolean;
}) {
  // On a phone only the search box shows until "More filters" is pressed.
  const [more, setMore] = useState(false);
  const extra = more ? "max-sm:w-full" : "max-sm:hidden";
  const field = (key: keyof EnquiryFilterValues, next: string) => onChange({ ...value, [key]: next });
  function submit(event: FormEvent) {
    event.preventDefault();
    onApply();
  }
  return <form onSubmit={submit} role="search" className="rounded-xl border bg-card p-4 max-sm:border-0 max-sm:bg-transparent max-sm:p-0">
    <fieldset disabled={disabled} className="min-w-0 gap-2 max-sm:flex max-sm:flex-wrap sm:grid sm:gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="grid min-w-0 gap-2 max-sm:flex-1 sm:col-span-2 lg:col-span-1">
        <Label htmlFor="enquiries-search" className="max-sm:sr-only">Search</Label>
        <div className="relative min-w-0">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="enquiries-search" value={value.q} onChange={(e) => field("q", e.target.value)} maxLength={200} placeholder="Name, company, phone or service" aria-label="Search enquiries" className="pl-8" />
        </div>
      </div>
      <div className={`grid gap-2 ${extra}`}><Label htmlFor="enquiries-service">Service</Label><select id="enquiries-service" value={value.service} onChange={(e) => field("service", e.target.value)} className={enquirySelectClass}><option value="">All services</option>{services.map((service) => <option key={service} value={service}>{service}</option>)}</select></div>
      <div className={`grid min-w-0 gap-2 ${extra}`}><Label htmlFor="enquiries-from">Received from (IST)</Label><Input id="enquiries-from" type="date" value={value.from} max={value.to || undefined} onChange={(e) => field("from", e.target.value)} className="min-w-0" /></div>
      <div className={`grid min-w-0 gap-2 ${extra}`}><Label htmlFor="enquiries-to">Received to (IST)</Label><Input id="enquiries-to" type="date" value={value.to} min={value.from || undefined} onChange={(e) => field("to", e.target.value)} className="min-w-0" /></div>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4"><Button type="submit" variant="outline"><Search /> <span className="max-sm:sr-only">Search</span></Button><Button type="button" variant="ghost" className="sm:hidden" aria-expanded={more} onClick={() => setMore(!more)}><SlidersHorizontal /> <span className="sr-only">{more ? "Fewer filters" : "More filters"}</span></Button>{hasFilters && <Button type="button" variant="ghost" onClick={onClear}><X className="sm:hidden" /> <span className="max-sm:sr-only">Clear filters</span></Button>}<p className={`text-xs text-muted-foreground ${extra}`}>Dates include the full day in India Standard Time.</p></div>
    </fieldset>
  </form>;
}
