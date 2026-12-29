import { createHash, randomUUID } from "node:crypto";
import { constants, lstatSync, mkdirSync, realpathSync } from "node:fs";
import * as fs from "node:fs/promises";
import path from "node:path";
import { ENQUIRY_ID_RE, ENQUIRY_STATUSES, FINISHED_STATUSES, LEAD_STAGES, EnquiryStoreError, enquiryReplyRecipient, statusAfterReply, type Enquiry, type EnquiryData, type EnquiryList, type EnquiryNotification, type EnquiryStatus, type EnquiryStore, type EnquiryQuery, type EnquiryReply, type EnquirySummary, type EnquiryBulkResult, type LeadStage } from "../lib/enquiries";
import { adClick, hasAdClick, leadSource } from "../lib/ad-click";
import { enquiryContactKeys } from "../lib/enquiry-contact";

const queues = new Map<string, Promise<unknown>>();
const caches = new Map<string, Map<string, { signature: string; record: EnquirySummary }>>();
const FIELDS = ["name", "phone", "city", "company", "email", "staffRequired", "service", "message", "source", "page", "formType"] as const;
const NOTIFICATIONS: EnquiryNotification[] = ["pending", "sent", "failed", "disabled"];
const REPLY_STATUSES = ["draft", "sending", "sent", "failed", "unknown", "recorded"];
const STAGES = Object.keys(LEAD_STAGES) as LeadStage[];
const MAX_RECORD_BYTES = 4 * 1024 * 1024;
const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === "ENOENT";
const fail = () => new EnquiryStoreError(503, "Enquiry storage is temporarily unavailable. Please try again.");
const validDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value));

function normalizeData(input: EnquiryData): EnquiryData {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new EnquiryStoreError(400, "Invalid enquiry.");
  const result: Record<string, string> = {};
  for (const field of FIELDS) {
    const value = input[field];
    if (value !== undefined && typeof value !== "string") throw new EnquiryStoreError(400, "Invalid enquiry.");
    const text = value?.trim() || "";
    if (text.length > (field === "message" ? 2000 : 200)) throw new EnquiryStoreError(400, "Invalid enquiry.");
    if (text) result[field] = text;
  }
  if (!result.name || !result.phone || !result.city) throw new EnquiryStoreError(400, "Invalid enquiry.");
  return result as EnquiryData;
}

/** Private Node storage, independent of the public content repository and release directory. */
export function createEnquiryStore(directory: string): EnquiryStore {
  if (!path.isAbsolute(directory)) throw new EnquiryStoreError(400, "Enquiry storage requires an absolute directory.");
  const absolute = path.resolve(directory);
  const anchor = path.parse(absolute).root;
  const parts = absolute.slice(anchor.length).split(path.sep).filter(Boolean);
  // Refuse existing symlinks/junctions before creating any missing directories.
  let current = anchor;
  for (const part of parts) {
    current = path.join(current, part);
    try { mkdirSync(current, { mode: 0o700 }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw fail(); }
    const info = lstatSync(current);
    if (info.isSymbolicLink() || !info.isDirectory()) throw fail();
  }
  const root = realpathSync(absolute);
  if (!caches.has(root)) caches.set(root, new Map());
  const cache = caches.get(root)!;

  async function checkRoot() {
    let value = anchor;
    for (const part of parts) {
      value = path.join(value, part);
      const info = await fs.lstat(value);
      if (info.isSymbolicLink() || !info.isDirectory()) throw fail();
    }
  }

  function idOf(id: string) {
    if (typeof id !== "string" || !ENQUIRY_ID_RE.test(id)) throw new EnquiryStoreError(400, "Invalid enquiry ID.");
    return id.toLowerCase();
  }

  async function safeFile(name: string) {
    await checkRoot();
    const filename = path.join(root, name);
    try {
      const info = await fs.lstat(filename);
      if (info.isSymbolicLink() || !info.isFile() || info.nlink > 1) throw fail();
    } catch (error) { if (!missing(error)) throw error; }
    return filename;
  }

  function serial<T>(action: () => Promise<T>): Promise<T> {
    const prior = queues.get(root) ?? Promise.resolve();
    const next = prior.catch(() => undefined).then(action).catch((error) => {
      if (error instanceof EnquiryStoreError) throw error;
      throw fail();
    });
    queues.set(root, next);
    void next.finally(() => { if (queues.get(root) === next) queues.delete(root); }).catch(() => undefined);
    return next;
  }

  async function read(id: string): Promise<Enquiry | null> {
    let file;
    try { file = await fs.open(await safeFile(`${idOf(id)}.json`), constants.O_RDONLY | (constants.O_NOFOLLOW || 0)); }
    catch (error) { if (missing(error)) return null; throw error; }
    let raw: unknown;
    try {
      const info = await file.stat();
      if (!info.isFile() || info.nlink > 1 || info.size > MAX_RECORD_BYTES) throw fail();
      raw = JSON.parse(await file.readFile("utf8"));
    } finally { await file.close(); }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw fail();
    const record = raw as Enquiry;
    if (record.id !== idOf(id) || !validDate(record.receivedAt) || !validDate(record.updatedAt) || !ENQUIRY_STATUSES.includes(record.status) ||
      !NOTIFICATIONS.includes(record.notification) || typeof record.notes !== "string" || record.notes.length > 5000) throw fail();
    let data: EnquiryData;
    try { data = normalizeData(record.data); } catch { throw fail(); }
    const replies = record.replies ?? [];
    const seen = new Set<string>();
    if (!Array.isArray(replies) || replies.length > 100) throw fail();
    for (const reply of replies) {
      if (!reply || typeof reply !== "object" || typeof reply.id !== "string" || !ENQUIRY_ID_RE.test(reply.id) || seen.has(reply.id) ||
        !validDate(reply.createdAt) || !validDate(reply.updatedAt) || typeof reply.author !== "string" || !reply.author || reply.author.length > 100 ||
        !["email", "whatsapp"].includes(reply.channel) || typeof reply.to !== "string" || !reply.to || reply.to.length > 320 ||
        typeof reply.subject !== "string" || reply.subject.length > 160 || /[\x00-\x1f\x7f]/.test(reply.subject) ||
        typeof reply.message !== "string" || reply.message.length > 5000 || !REPLY_STATUSES.includes(reply.status) ||
        (reply.error !== undefined && (typeof reply.error !== "string" || reply.error.length > 300)) ||
        (reply.providerMessageId !== undefined && (typeof reply.providerMessageId !== "string" || reply.providerMessageId.length > 300))) throw fail();
      seen.add(reply.id);
    }
    // Leads from before these fields existed simply have none of them; their files are not rewritten.
    const click = adClick((key) => record[key]);
    const stages = Object.fromEntries(STAGES.filter((stage) => validDate(record[stage])).map((stage) => [stage, record[stage]]));
    return { id: record.id, receivedAt: record.receivedAt, updatedAt: record.updatedAt, status: record.status, notes: record.notes, data, notification: record.notification, replies, source: leadSource(click), ...click, ...stages };
  }

  async function required(id: string) {
    const enquiry = await read(id);
    if (!enquiry) throw new EnquiryStoreError(404, "This enquiry was not found.");
    return enquiry;
  }

  async function write(enquiry: Enquiry) {
    const serialized = JSON.stringify(enquiry) + "\n";
    if (Buffer.byteLength(serialized, "utf8") > MAX_RECORD_BYTES) throw new EnquiryStoreError(400, "This enquiry has reached the storage limit. Its existing history has been kept.");
    cache.delete(enquiry.id);
    const target = await safeFile(`${idOf(enquiry.id)}.json`);
    const name = `.enquiry-${randomUUID()}.tmp`;
    const temporary = await safeFile(name);
    let file;
    try {
      file = await fs.open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW || 0), 0o600);
      await file.writeFile(serialized, "utf8");
      await file.sync();
      await file.close();
      file = undefined;
      await safeFile(`${enquiry.id}.json`);
      await fs.rename(temporary, target);
      // On Unix, persist the directory entry as well as the file contents.
      if (process.platform !== "win32") {
        const folder = await fs.open(root, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
        try { await folder.sync(); } finally { await folder.close(); }
      }
    } finally {
      if (file) await file.close();
      await fs.unlink(temporary).catch((error) => { if (!missing(error)) throw error; });
    }
  }

  const fingerprint = (data: EnquiryData) => createHash("sha256").update(JSON.stringify(normalizeData(data))).digest("hex");
  const advance = (previous: string) => new Date(Math.max(Date.now(), Date.parse(previous) + 1)).toISOString();

  /**
   * The lead with this status, and the time of each stage it now reaches for the first time. A lead that
   * was already in a stage before its time was kept gets no time for it: the real one is not known.
   */
  function withStatus(enquiry: Enquiry, status: EnquiryStatus): Enquiry {
    const updatedAt = advance(enquiry.updatedAt);
    const reached = STAGES.filter((stage) => !enquiry[stage] && LEAD_STAGES[stage].includes(status) && !LEAD_STAGES[stage].includes(enquiry.status));
    return { ...enquiry, status, updatedAt, ...Object.fromEntries(reached.map((stage) => [stage, updatedAt])) };
  }

  function summary(enquiry: Enquiry): EnquirySummary {
    const { replies, ...rest } = enquiry;
    return { ...structuredClone(rest), replyCount: replies.length, ...(replies.length ? { lastReplyAt: replies.at(-1)!.createdAt } : {}) };
  }

  /**
   * Validate metadata on every scan; only read and parse records whose files changed. `tolerant`
   * skips unreadable records instead of failing, for checks that must never block a new lead.
   */
  async function records(tolerant = false) {
    await checkRoot();
    const names = (await fs.readdir(root)).filter((name) => name.endsWith(".json") && name === name.toLowerCase() && ENQUIRY_ID_RE.test(name.slice(0, -5)));
    const present = new Set(names.map((name) => name.slice(0, -5)));
    for (const id of cache.keys()) if (!present.has(id)) cache.delete(id);
    const result: EnquirySummary[] = [];
    for (const name of names) {
      try {
        const id = name.slice(0, -5);
        const info = await fs.lstat(path.join(root, name));
        if (info.isSymbolicLink() || !info.isFile() || info.nlink > 1 || info.size > MAX_RECORD_BYTES) throw fail();
        const signature = `${info.dev}:${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`;
        let entry = cache.get(id);
        if (!entry || entry.signature !== signature) {
          entry = { signature, record: summary(await required(id)) };
          if (cache.has(id) || cache.size < 2000) cache.set(id, entry);
        }
        result.push(entry.record);
      } catch (error) {
        if (!tolerant) throw error;
      }
    }
    return result;
  }

  /** The latest open (not finished) request from the same phone number or email received within the window. */
  async function openRequestFrom(data: EnquiryData, windowMs: number) {
    const keys = new Set(enquiryContactKeys(data));
    if (!keys.size) return null;
    const since = Date.now() - windowMs;
    let latest: EnquirySummary | null = null;
    for (const enquiry of await records(true)) {
      if (FINISHED_STATUSES.includes(enquiry.status) || Date.parse(enquiry.receivedAt) < since || (latest && enquiry.receivedAt <= latest.receivedAt)) continue;
      if (enquiryContactKeys(enquiry.data).some((key) => keys.has(key))) latest = enquiry;
    }
    return latest;
  }

  function day(value: string | undefined, end = false) {
    if (value === undefined || value === "") return undefined;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new EnquiryStoreError(400, "Use valid dates in YYYY-MM-DD format.");
    const utc = Date.parse(`${value}T00:00:00.000Z`);
    if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0, 10) !== value) throw new EnquiryStoreError(400, "Use valid dates in YYYY-MM-DD format.");
    return utc - 330 * 60_000 + (end ? 24 * 60 * 60_000 : 0);
  }

  async function filtered(query: EnquiryQuery = {}) {
    const { q = "", status, service = "", from, to, sort = "newest", page = 1, pageSize = 50 } = query;
    if (typeof q !== "string" || q.length > 200 || (status !== undefined && !ENQUIRY_STATUSES.includes(status)) ||
      typeof service !== "string" || service.length > 200 || !["newest", "oldest", "updated"].includes(sort) ||
      !Number.isSafeInteger(page) || page < 1 || ![25, 50, 100].includes(pageSize)) throw new EnquiryStoreError(400, "Invalid enquiry filter.");
    const start = day(from), end = day(to, true);
    if (start !== undefined && end !== undefined && start >= end) throw new EnquiryStoreError(400, "The start date must not follow the end date.");
    const entries = await records();
    const counts = { ...Object.fromEntries(ENQUIRY_STATUSES.map((key) => [key, 0])), total: entries.length } as EnquiryList["counts"];
    for (const enquiry of entries) counts[enquiry.status]++;
    const services = [...new Set(entries.map((enquiry) => enquiry.data.service).filter((value): value is string => !!value))].sort((a, b) => a.localeCompare(b));
    const search = q.trim().toLocaleLowerCase();
    const matches = entries.filter((enquiry) => {
      const received = Date.parse(enquiry.receivedAt);
      return (!status || enquiry.status === status) && (!service || enquiry.data.service === service) &&
        (start === undefined || received >= start) && (end === undefined || received < end) &&
        (!search || [...Object.values(enquiry.data), enquiry.notes, enquiry.id].join(" ").toLocaleLowerCase().includes(search));
    }).sort((a, b) => sort === "oldest" ? a.receivedAt.localeCompare(b.receivedAt) || a.id.localeCompare(b.id)
      : sort === "updated" ? b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id)
        : b.receivedAt.localeCompare(a.receivedAt) || b.id.localeCompare(a.id));
    return { matches, counts, services, page, pageSize };
  }

  function recipient(enquiry: Enquiry, channel: EnquiryReply["channel"]) {
    const to = enquiryReplyRecipient(enquiry.data, channel);
    if (!to) throw new EnquiryStoreError(400, channel === "email" ? "This enquiry does not have a valid email address." : "This enquiry does not have an unambiguous WhatsApp number.");
    return to;
  }

  return {
    receive: (input, submissionId, notification = "pending", options = {}) => serial(async () => {
      const data = normalizeData(input);
      const id = submissionId === undefined ? randomUUID() : idOf(submissionId);
      if (notification !== "pending" && notification !== "disabled") throw new EnquiryStoreError(400, "Invalid notification status.");
      const windowMs = options.repeatWindowMs ?? 0;
      if (typeof windowMs !== "number" || !(windowMs >= 0)) throw new EnquiryStoreError(400, "Invalid repeat window.");
      const existing = await read(id);
      if (existing) {
        if (fingerprint(existing.data) !== fingerprint(data)) throw new EnquiryStoreError(409, "This submission ID was already used. Please submit the form again.");
        return { enquiry: existing, created: false };
      }
      // Checked inside the queue, so simultaneous submissions from one person still create one request.
      const earlier = windowMs > 0 ? await openRequestFrom(data, windowMs) : null;
      if (earlier) return { enquiry: await required(earlier.id), created: false, duplicate: true };
      const now = new Date().toISOString();
      const click = adClick((key) => options.click?.[key]);
      const enquiry: Enquiry = { id, receivedAt: now, updatedAt: now, status: "new", notes: "", data, notification, replies: [], source: leadSource(click), ...click };
      await write(enquiry);
      return { enquiry, created: true };
    }),
    get: (id) => serial(() => required(id)),
    list: (query = {}) => serial(async () => {
      const { matches, counts, services, page, pageSize } = await filtered(query);
      return { items: structuredClone(matches.slice((page - 1) * pageSize, page * pageSize)), total: matches.length, page, pageSize, counts, services };
    }),
    exportEnquiries: (query = {}) => serial(async () => {
      let ids: Set<string> | undefined;
      if (query.ids !== undefined) {
        if (!Array.isArray(query.ids) || !query.ids.length || query.ids.length > 100) throw new EnquiryStoreError(400, "Select between 1 and 100 enquiries.");
        ids = new Set(query.ids.map(idOf));
      }
      const { matches } = await filtered({ ...query, page: 1, pageSize: 50 });
      return structuredClone(matches.filter((enquiry) => !ids || ids.has(enquiry.id)));
    }),
    // One unreadable record must not stop Google Ads from getting the others.
    adLeads: () => serial(async () => structuredClone((await records(true)).filter(hasAdClick)).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))),
    bulkUpdate: (items, status) => serial(async () => {
      if (!Array.isArray(items) || !items.length || items.length > 100 || !ENQUIRY_STATUSES.includes(status)) throw new EnquiryStoreError(400, "Select between 1 and 100 enquiries and a valid status.");
      const normalized = items.map((item) => {
        if (!item || !validDate(item.updatedAt)) throw new EnquiryStoreError(400, "Invalid enquiry version.");
        return { id: idOf(item.id), updatedAt: item.updatedAt };
      });
      if (new Set(normalized.map((item) => item.id)).size !== normalized.length) throw new EnquiryStoreError(400, "Select each enquiry only once.");
      const result: EnquiryBulkResult = { updated: [], errors: [] };
      for (const item of normalized) {
        try {
          const enquiry = await required(item.id);
          if (enquiry.updatedAt !== item.updatedAt) throw new EnquiryStoreError(409, "Someone else updated this enquiry. Reload it before saving.");
          const updated = enquiry.status === status ? enquiry : withStatus(enquiry, status);
          if (updated !== enquiry) await write(updated);
          result.updated.push(summary(updated));
        } catch (error) {
          result.errors.push({ id: item.id, status: error instanceof EnquiryStoreError ? error.status : 503, error: error instanceof EnquiryStoreError ? error.message : "Could not update this enquiry. Please try again." });
        }
      }
      return result;
    }),
    update: (input) => serial(async () => {
      if (!input || !ENQUIRY_STATUSES.includes(input.status) || typeof input.notes !== "string" || input.notes.length > 5000 || !validDate(input.updatedAt))
        throw new EnquiryStoreError(400, "Invalid enquiry update.");
      const enquiry = await required(input.id);
      if (enquiry.updatedAt !== input.updatedAt) throw new EnquiryStoreError(409, "Someone else updated this enquiry. Reload it before saving.");
      const notes = input.notes.trim();
      if (enquiry.status === input.status && enquiry.notes === notes) return enquiry;
      const updated = { ...withStatus(enquiry, input.status), notes };
      await write(updated);
      return updated;
    }),
    setNotification: (id, notification) => serial(async () => {
      if (!NOTIFICATIONS.includes(notification)) throw new EnquiryStoreError(400, "Invalid notification status.");
      const enquiry = await required(id);
      if (enquiry.notification === notification) return enquiry;
      const updated = { ...enquiry, notification, updatedAt: advance(enquiry.updatedAt) };
      await write(updated);
      return updated;
    }),
    prepareReply: (input) => serial(async () => {
      if (!input || !["draft", "send", "record"].includes(input.action) || !["email", "whatsapp"].includes(input.channel) ||
        typeof input.subject !== "string" || input.subject.length > 160 || /[\x00-\x1f\x7f]/.test(input.subject) ||
        typeof input.message !== "string" || input.message.length > 5000 || typeof input.author !== "string" || !input.author || input.author.length > 100)
        throw new EnquiryStoreError(400, "Enter a valid reply (subject up to 160 characters and message up to 5000).");
      const id = idOf(input.replyId);
      const enquiry = await required(input.id);
      const to = recipient(enquiry, input.channel);
      const subject = input.subject.trim(), message = input.message.trim();
      if (input.action !== "draft" && (!message || (input.channel === "email" && !subject))) throw new EnquiryStoreError(400, "Enter a subject and message before sending or recording a reply.");
      if (input.action === "send" && input.channel !== "email") throw new EnquiryStoreError(400, "WhatsApp replies must be sent in WhatsApp and then recorded here.");
      const existing = enquiry.replies.find((reply) => reply.id === id);
      const same = existing && existing.channel === input.channel && existing.to === to && existing.subject === subject && existing.message === message;
      if (existing && existing.status !== "draft") {
        if (!same) throw new EnquiryStoreError(409, "An attempted reply cannot be changed. Create a new draft.");
        if (input.action === "draft") throw new EnquiryStoreError(409, "This reply has already been attempted. Create a new draft.");
        if (input.action === "record" && existing.status !== "recorded") throw new EnquiryStoreError(409, "Only a draft can be marked as replied externally.");
        return { enquiry, reply: existing, send: false };
      }
      if (input.action === "record" && !existing) throw new EnquiryStoreError(409, "Save a draft before recording a reply sent externally.");
      // An identical draft-save retry is a no-op; action changes still require the latest draft version.
      if (existing && same && input.action === "draft") return { enquiry, reply: existing, send: false };
      if (existing && input.updatedAt !== existing.updatedAt) throw new EnquiryStoreError(409, "Someone else updated this reply draft. Reload it before saving.");
      if (!existing && input.updatedAt !== undefined) throw new EnquiryStoreError(409, "This reply draft no longer exists. Reload the enquiry.");
      if (!existing && enquiry.replies.length >= 100) throw new EnquiryStoreError(400, "This enquiry already has 100 replies. Existing history has been kept.");
      const now = existing ? advance(existing.updatedAt) : new Date().toISOString();
      const reply: EnquiryReply = { id, createdAt: existing?.createdAt ?? now, updatedAt: now, author: input.author, channel: input.channel, to, subject, message,
        status: input.action === "draft" ? "draft" : input.action === "record" ? "recorded" : "sending" };
      const replies = existing ? enquiry.replies.map((item) => item.id === id ? reply : item) : [...enquiry.replies, reply];
      const updated: Enquiry = { ...enquiry, replies, updatedAt: advance(enquiry.updatedAt), status: input.action === "record" ? statusAfterReply(enquiry.status) : enquiry.status };
      await write(updated);
      return { enquiry: updated, reply, send: input.action === "send" };
    }),
    finishReply: (id, replyId, result) => serial(async () => {
      const enquiry = await required(id);
      const key = idOf(replyId);
      const existing = enquiry.replies.find((reply) => reply.id === key);
      if (!existing) throw new EnquiryStoreError(404, "This reply was not found.");
      if (existing.status !== "sending") return enquiry;
      if (!["sent", "failed", "unknown"].includes(result.status) ||
        (result.error !== undefined && (typeof result.error !== "string" || result.error.length > 300)) ||
        (result.providerMessageId !== undefined && (typeof result.providerMessageId !== "string" || result.providerMessageId.length > 300))) throw fail();
      const reply: EnquiryReply = { ...existing, status: result.status, updatedAt: advance(existing.updatedAt),
        ...(result.error ? { error: result.error } : {}), ...(result.providerMessageId ? { providerMessageId: result.providerMessageId } : {}) };
      const updated: Enquiry = { ...enquiry, replies: enquiry.replies.map((item) => item.id === key ? reply : item), updatedAt: advance(enquiry.updatedAt),
        status: result.status === "sent" ? statusAfterReply(enquiry.status) : enquiry.status };
      await write(updated);
      return updated;
    }),
  };
}
