import type { EnquiryStatus } from "@/lib/enquiries";
import { Badge } from "@/components/ui/badge";

export const enquiryStatusLabels: Record<EnquiryStatus, string> = { new: "New", contacted: "Contacted", closed: "Closed" };
const statusClass: Record<EnquiryStatus, string> = {
  new: "border-blue-200 bg-blue-50 text-blue-800",
  contacted: "border-amber-200 bg-amber-50 text-amber-800",
  closed: "border-green-200 bg-green-50 text-green-800",
};

export function enquiryDateTime(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "—";
}

export function EnquiryStatusBadge({ value }: { value: EnquiryStatus }) {
  return <Badge variant="outline" className={statusClass[value]}>{enquiryStatusLabels[value]}</Badge>;
}
