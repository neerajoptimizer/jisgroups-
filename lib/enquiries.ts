import type { AdClick, LeadSource } from "./ad-click";

// Saved records are validated against this list, so never remove a status that is already in use.
export const ENQUIRY_STATUSES = ["new", "not-contacted", "contacted", "qualified", "not-qualified", "negotiation", "won", "lost", "closed"] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
/** Finished enquiries: the same person may send a new one. */
export const FINISHED_STATUSES: readonly EnquiryStatus[] = ["not-qualified", "won", "lost", "closed"];
/**
 * Stages reported to Google Ads (lib/ads-feed.ts), with the statuses that count as each. The first time
 * a lead gets one of them is saved once, in UTC. Negotiation follows qualifying, and a lead can be won
 * without either step being recorded, so both also count as qualified.
 */
export type LeadStage = "qualified_at" | "converted_at" | "not_qualified_at";
export const LEAD_STAGES: Record<LeadStage, readonly EnquiryStatus[]> = {
  qualified_at: ["qualified", "negotiation", "won"],
  converted_at: ["won"],
  not_qualified_at: ["not-qualified"],
};
/** Replying to an enquiry nobody has contacted yet marks it contacted; later stages are kept. */
export const statusAfterReply = (status: EnquiryStatus): EnquiryStatus => status === "new" || status === "not-contacted" ? "contacted" : status;
export type EnquiryNotification = "pending" | "sent" | "failed" | "disabled";
export type EnquiryReplyStatus = "draft" | "sending" | "sent" | "failed" | "unknown" | "recorded";
export type EnquiryReply = {
  id: string;
  createdAt: string;
  updatedAt: string;
  author: string;
  channel: "email" | "whatsapp";
  to: string;
  subject: string;
  message: string;
  status: EnquiryReplyStatus;
  error?: string;
  providerMessageId?: string;
};
export type ReplyDelivery = { mode: "preview" | "email" | "unconfigured"; from?: string };
export type EnquiryReplyInput = {
  id: string;
  replyId: string;
  action: "draft" | "send" | "record";
  channel: EnquiryReply["channel"];
  subject: string;
  message: string;
  updatedAt?: string;
};
export type EnquiryReplyResult = { status: "sent" | "failed" | "unknown"; error?: string; providerMessageId?: string };
export type EnquiryData = {
  name: string;
  phone: string;
  city: string;
  company?: string;
  email?: string;
  staffRequired?: string;
  service?: string;
  message?: string;
  source?: string;
  page?: string;
  formType?: string;
};
export type Enquiry = AdClick & Partial<Record<LeadStage, string>> & {
  id: string;
  receivedAt: string;
  updatedAt: string;
  status: EnquiryStatus;
  notes: string;
  data: EnquiryData;
  notification: EnquiryNotification;
  replies: EnquiryReply[];
  /** "Google Ads" when there is a click ID. (data.source is the form the lead was sent from.) */
  source: LeadSource;
};
export type EnquirySummary = Omit<Enquiry, "replies"> & { replyCount: number; lastReplyAt?: string };
export type EnquiryQuery = { q?: string; status?: EnquiryStatus; service?: string; from?: string; to?: string; sort?: "newest" | "oldest" | "updated"; page?: number; pageSize?: 25 | 50 | 100 };
export type EnquiryList = {
  items: EnquirySummary[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<EnquiryStatus | "total", number>;
  services: string[];
};
export type EnquiryBulkResult = { updated: EnquirySummary[]; errors: { id: string; status: number; error: string }[] };
export type EnquiryUpdate = Pick<Enquiry, "id" | "status" | "notes" | "updatedAt">;
/**
 * `repeatWindowMs`: refuse a new request while the same person has an open one received within this time.
 * `click`: the ad click that brought the lead.
 */
export type ReceiveOptions = { repeatWindowMs?: number; click?: AdClick };
/** `duplicate`: nothing was saved, because `enquiry`, an open request from the same person, already exists. */
export type Received = { enquiry: Enquiry; created: boolean; duplicate?: boolean };
export interface EnquiryStore {
  receive(data: EnquiryData, submissionId?: string, notification?: "pending" | "disabled", options?: ReceiveOptions): Promise<Received>;
  list(query?: EnquiryQuery): Promise<EnquiryList>;
  exportEnquiries(query?: EnquiryQuery & { ids?: string[] }): Promise<EnquirySummary[]>;
  /** Every lead with a click ID, newest first. */
  adLeads(): Promise<EnquirySummary[]>;
  bulkUpdate(items: Pick<Enquiry, "id" | "updatedAt">[], status: EnquiryStatus): Promise<EnquiryBulkResult>;
  get(id: string): Promise<Enquiry>;
  update(input: EnquiryUpdate): Promise<Enquiry>;
  setNotification(id: string, notification: EnquiryNotification): Promise<Enquiry>;
  prepareReply(input: EnquiryReplyInput & { author: string }): Promise<{ enquiry: Enquiry; reply: EnquiryReply; send: boolean }>;
  finishReply(id: string, replyId: string, result: EnquiryReplyResult): Promise<Enquiry>;
}

export const ENQUIRY_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Canonical recipient shared by the inbox and server; never accept a recipient from a reply request. */
export function enquiryReplyRecipient(data: EnquiryData, channel: EnquiryReply["channel"]): string | null {
  if (channel === "email") {
    const email = data.email || "";
    return email.length <= 254 && /^[^\s@<>,;:"\\\x00-\x1f\x7f]+@[^\s@<>,;:"\\\x00-\x1f\x7f]+\.[^\s@<>,;:"\\\x00-\x1f\x7f]+$/.test(email) ? email : null;
  }
  const phone = data.phone.trim();
  if (!/^\+?[0-9\s()-]+$/.test(phone)) return null;
  const digits = phone.replace(/\D/g, "");
  if (/^[6-9]\d{9}$/.test(digits)) return `91${digits}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return digits;
  return phone.startsWith("+") && /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

/** Safe messages only: never include submitted details, filesystem paths or provider errors. */
export class EnquiryStoreError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "EnquiryStoreError";
  }
}
