import type { LeadSource } from "@/lib/ad-click";
import type { EnquiryStatus } from "@/lib/enquiries";
import { Badge } from "@/components/ui/badge";

export const enquiryStatusLabels: Record<EnquiryStatus, string> = {
  new: "New", "not-contacted": "Not Contacted", contacted: "Contacted", qualified: "Qualified", "not-qualified": "Not Qualified",
  negotiation: "Negotiation", won: "Won", lost: "Lost", closed: "Closed",
};
export const enquiryStatusClass: Record<EnquiryStatus, string> = {
  new: "border-blue-200 bg-blue-50 text-blue-800",
  "not-contacted": "border-slate-200 bg-slate-50 text-slate-800",
  contacted: "border-amber-200 bg-amber-50 text-amber-800",
  qualified: "border-purple-200 bg-purple-50 text-purple-800",
  "not-qualified": "border-orange-200 bg-orange-50 text-orange-800",
  negotiation: "border-cyan-200 bg-cyan-50 text-cyan-800",
  won: "border-green-200 bg-green-50 text-green-800",
  lost: "border-red-200 bg-red-50 text-red-800",
  closed: "border-gray-300 bg-gray-100 text-gray-800",
};

export function enquiryDateTime(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "—";
}

/** Leads from Google ads stand out. */
export function EnquirySource({ value }: { value: LeadSource }) {
  return value === "Google Ads" ? <Badge variant="secondary">{value}</Badge> : <>{value}</>;
}

export function EnquiryStatusBadge({ value }: { value: EnquiryStatus }) {
  return <Badge variant="outline" className={enquiryStatusClass[value]}>{enquiryStatusLabels[value]}</Badge>;
}
