import { AD_CLICK_KEYS, type AdClick } from "./ad-click";
import { LEAD_STAGES, type EnquirySummary, type EnquiryStatus, type LeadStage } from "./enquiries";

/** The file Google Ads Data Manager fetches every day; it needs an address ending in .csv. */
export const ADS_FEED_PATH = "/feeds/google-ads-leads.csv";

/** The conversion actions in Google Ads, which must have exactly these names. */
export const CONVERSIONS: Record<LeadStage, string> = {
  qualified_at: "Qualified Lead - CRM",
  converted_at: "Converted Lead - CRM",
  not_qualified_at: "Not Qualified - CRM",
};
const FEED_MS = 60 * 24 * 60 * 60_000;
const COLUMNS = [...AD_CLICK_KEYS, "email", "phone", "conversion_name", "conversion_time", "value", "currency"];

export type LeadConversion = { name: string; at: string };
export type AdsFeedOverview = {
  /** False until the server configuration has the feed's username and password. */
  configured: boolean;
  /** Whether Not Qualified leads are sent too. */
  notQualified: boolean;
  /** The last time the file was fetched with the right password, by which program, and its number of rows. */
  lastFetch: { at: string; rows: number; agent: string } | null;
  leads: (AdClick & { id: string; name: string; company?: string; status: EnquiryStatus; receivedAt: string; conversions: LeadConversion[] })[];
};

/**
 * What the feed says about a lead with a click ID: one conversion for each stage it is still in and
 * reached in the last 60 days. A won lead is also still qualified; a lost or closed one is neither.
 */
export function leadConversions(lead: EnquirySummary, notQualified: boolean, now = Date.now()): LeadConversion[] {
  return (Object.keys(CONVERSIONS) as LeadStage[]).flatMap((stage) => {
    const at = lead[stage];
    if (!at || !LEAD_STAGES[stage].includes(lead.status) || now - Date.parse(at) > FEED_MS) return [];
    return stage === "not_qualified_at" && !notQualified ? [] : [{ name: CONVERSIONS[stage], at }];
  });
}

/** Lowercase, or empty when Google could not match it anyway. */
export function feedEmail(email = "") {
  const text = email.trim().toLowerCase();
  return text.length <= 254 && /^[a-z0-9][a-z0-9._%+'-]*@(?:[a-z0-9-]+\.)+[a-z0-9-]{2,}$/.test(text) ? text : "";
}

/** +91XXXXXXXXXX. A number typed with another country's code keeps that code; an unclear one is left out. */
export function feedPhone(phone: string) {
  const typed = phone.trim().replace(/^00/, "+");
  const digits = typed.replace(/\D/g, "");
  if (typed.startsWith("+") && !digits.startsWith("91")) return /^[1-9]\d{9,13}$/.test(digits) ? `+${digits}` : "";
  const indian = /^(?:91)?0?([1-9]\d{9})$/.exec(digits);
  return indian ? `+91${indian[1]}` : "";
}

/** "2026-12-29 14:30:00+05:30": India has no daylight saving. */
const indiaTime = (iso: string) => `${new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 19).replace("T", " ")}+05:30`;

/** The file itself. No value needs quotes: click IDs, emails and phone numbers are checked character by character. */
export function adsFeedCsv(leads: EnquirySummary[], notQualified: boolean, now = Date.now()) {
  const rows = leads.flatMap((lead) =>
    leadConversions(lead, notQualified, now).map(({ name, at }) => [
      ...AD_CLICK_KEYS.map((key) => lead[key] ?? ""), feedEmail(lead.data.email), feedPhone(lead.data.phone), name, indiaTime(at), "1", "INR",
    ]),
  );
  return { csv: [COLUMNS, ...rows].map((row) => `${row.join(",")}\r\n`).join(""), rows: rows.length };
}
