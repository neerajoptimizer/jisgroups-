import type { EnquirySummary } from "../lib/enquiries";

/** Spreadsheet-safe text: preserve newlines and quotes without allowing formulas to execute. */
function cell(input: unknown) {
  const text = input === undefined || input === null ? "" : String(input);
  const guarded = /^[\s\x00-\x1f\x7f]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text) ? `'${text}` : text;
  return `"${guarded.replace(/"/g, '""')}"`;
}

export function enquiriesCsv(items: EnquirySummary[]): string {
  const rows: unknown[][] = [["ID", "Received at (UTC)", "Updated at (UTC)", "Status", "Name", "Company", "Phone", "Email", "City", "Service", "Staff required", "Message", "Form", "Page", "Form type", "Internal notes", "Notification", "Reply count", "Last reply at (UTC)",
    "Source", "gclid", "gbraid", "wbraid", "Qualified at (UTC)", "Converted at (UTC)", "Not qualified at (UTC)"]];
  for (const item of items) rows.push([
    item.id, item.receivedAt, item.updatedAt, item.status, item.data.name, item.data.company, item.data.phone, item.data.email,
    item.data.city, item.data.service, item.data.staffRequired, item.data.message, item.data.source, item.data.page,
    item.data.formType, item.notes, item.notification, item.replyCount, item.lastReplyAt,
    item.source, item.gclid, item.gbraid, item.wbraid, item.qualified_at, item.converted_at, item.not_qualified_at,
  ]);
  return `\ufeff${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}
