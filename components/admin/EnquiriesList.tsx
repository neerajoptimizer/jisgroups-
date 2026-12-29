"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Download, Inbox, Loader2, Pencil, RefreshCw } from "lucide-react";
import { ENQUIRY_STATUSES, type EnquiryList, type EnquiryStatus } from "@/lib/enquiries";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "./client";
import { hashOf, useAdmin, useUnsavedChanges } from "./context";
import { PageHeader } from "./fields";
import { Spinner } from "./AdminApp";
import { ContactButtons } from "./ContactButtons";
import { LeadAlerts } from "./LeadAlerts";
import { EnquiryFilters, emptyEnquiryFilters, enquirySelectClass, type EnquiryFilterValues } from "./EnquiryFilters";
import { EnquirySource, enquiryStatusClass, enquiryStatusLabels, enquiryDateTime } from "./enquiry-display";

type Sort = "newest" | "oldest" | "updated";
type BulkError = { id: string; status: number; error: string };

export function EnquiriesList() {
  const { navigate, sessionExpired } = useAdmin();
  const [data, setData] = useState<EnquiryList | null>(null);
  const [draftFilters, setDraftFilters] = useState<EnquiryFilterValues>(emptyEnquiryFilters);
  const [filters, setFilters] = useState<EnquiryFilterValues>(emptyEnquiryFilters);
  const [status, setStatus] = useState<EnquiryStatus | "all">("all");
  const [sort, setSort] = useState<Sort>("newest");
  const [pageSize, setPageSize] = useState(50);
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(true);
  const [operation, setOperation] = useState<"export" | "bulk" | "remark" | "save" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selection, setSelection] = useState<Record<string, string>>({});
  const [bulkStatus, setBulkStatus] = useState<EnquiryStatus>("contacted");
  const [bulkErrors, setBulkErrors] = useState<BulkError[]>([]);
  // One remark is edited at a time; `operation` locks the rest of the list so the draft cannot be lost.
  const [remark, setRemark] = useState<{ id: string; text: string } | null>(null);
  useUnsavedChanges(!!remark && remark.text !== data?.items.find((item) => item.id === remark.id)?.notes);

  const params = new URLSearchParams({ sort });
  if (filters.q) params.set("q", filters.q);
  if (filters.service) params.set("service", filters.service);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (status !== "all") params.set("status", status);
  const filterQuery = params.toString();
  const selectedIds = Object.keys(selection);
  const hasFilters = Object.values(filters).some(Boolean) || status !== "all";
  const pendingFilters = JSON.stringify(draftFilters) !== JSON.stringify(filters);

  useEffect(() => {
    let active = true;
    setBusy(true);
    setError("");
    api<EnquiryList>(`/enquiries?${filterQuery}&page=${page}&pageSize=${pageSize}`)
      .then((result) => {
        if (!active) return;
        setData(result);
        const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));
        if (page > lastPage) setPage(lastPage);
      })
      .catch((e: ApiError) => {
        if (!active) return;
        if (e.status === 401) sessionExpired();
        setError(e.message);
      })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [filterQuery, page, pageSize, refresh, sessionExpired]);

  // Several people work through the leads at once: show their changes and new leads without a reload.
  useEffect(() => {
    if (busy || operation) return;
    let active = true;
    const update = () => {
      if (document.hidden) return;
      api<EnquiryList>(`/enquiries?${filterQuery}&page=${page}&pageSize=${pageSize}`)
        .then((result) => { if (active) setData(result); })
        .catch((e: ApiError) => { if (active && e.status === 401) sessionExpired(); }); // otherwise the next try may work
    };
    const timer = setInterval(update, 20_000);
    document.addEventListener("visibilitychange", update);
    return () => { active = false; clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, [busy, operation, filterQuery, page, pageSize, sessionExpired]);

  function changeFilters(next: EnquiryFilterValues, nextStatus = status) {
    if (operation) return;
    setFilters({ ...next, q: next.q.trim() }); setStatus(nextStatus); setPage(1); setSelection({}); setBulkErrors([]); setNotice("");
  }
  function selectOne(id: string, version: string, checked: boolean) {
    if (checked && !selection[id] && selectedIds.length >= 100) { setError("Select up to 100 enquiries at a time."); return; }
    setSelection((previous) => { const next = { ...previous }; if (checked) next[id] = version; else delete next[id]; return next; });
  }
  const allPageSelected = !!data?.items.length && data.items.every((item) => selection[item.id]);
  const somePageSelected = data?.items.some((item) => selection[item.id]);
  function selectPage(checked: boolean) {
    if (!data) return;
    const next = { ...selection };
    for (const item of data.items) { if (checked) next[item.id] = item.updatedAt; else delete next[item.id]; }
    if (Object.keys(next).length > 100) { setError("Select up to 100 enquiries at a time. Clear the selection before selecting this page."); return; }
    setSelection(next);
  }

  async function exportCsv(scope: "all" | "filtered" | "selected") {
    if (operation || busy || (scope === "selected" && !selectedIds.length)) return;
    setOperation("export"); setError(""); setNotice("");
    try {
      const query = scope === "all" ? "" : scope === "selected" ? new URLSearchParams({ ids: selectedIds.join(",") }).toString() : filterQuery;
      const response = await fetch(`/api/admin/enquiries/export.csv?${query}`, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { error?: string };
        throw new ApiError(response.status, result.error || "Could not export enquiries. Please try again.");
      }
      if (!response.headers.get("content-type")?.includes("text/csv")) throw new Error("The server did not return a CSV export. Please try again.");
      const href = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = href; link.download = `jis-enquiries-${scope}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
      setNotice(scope === "filtered" ? "CSV downloaded for all enquiries matching the applied filters." : scope === "selected" ? `CSV downloaded for ${selectedIds.length} selected enquiries.` : "CSV downloaded for all enquiries.");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) sessionExpired();
      setError(e instanceof Error ? e.message : "Could not download the CSV.");
    } finally { setOperation(null); }
  }

  async function updateSelected() {
    if (operation || busy || !selectedIds.length) return;
    setOperation("bulk"); setError(""); setNotice(""); setBulkErrors([]);
    try {
      const result = await api<{ updated: EnquiryList["items"]; errors: BulkError[] }>("/enquiries/bulk", {
        items: selectedIds.map((id) => ({ id, updatedAt: selection[id] })), status: bulkStatus,
      });
      setSelection({}); setBulkErrors(result.errors);
      setNotice(`${result.updated.length} ${result.updated.length === 1 ? "enquiry" : "enquiries"} updated to ${enquiryStatusLabels[bulkStatus].toLowerCase()}.${result.errors.length ? ` ${result.errors.length} could not be updated; review the errors below and select them again from the refreshed list.` : ""}`);
      setRefresh((n) => n + 1);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) sessionExpired();
      setError(e instanceof Error ? e.message : "Could not update the selected enquiries.");
    } finally { setOperation(null); }
  }

  async function saveRow(item: EnquiryList["items"][number], changes: { status?: EnquiryStatus; notes?: string }) {
    setOperation("save"); setError(""); setNotice("");
    try {
      await api("/enquiry", { id: item.id, status: item.status, notes: item.notes, updatedAt: item.updatedAt, ...changes });
      setNotice(`${changes.status ? "Status" : "Remark"} saved for ${item.data.name}.`);
      // The saved record has a new version, so an earlier selection of it is out of date.
      selectOne(item.id, "", false);
      setRemark(null); setOperation(null); setRefresh((n) => n + 1);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) sessionExpired();
      setError(e instanceof Error ? e.message : "Could not save this enquiry.");
      setOperation(remark ? "remark" : null);
    }
  }
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const serviceOptions = [...new Set([...(data?.services || []), ...(draftFilters.service ? [draftFilters.service] : [])])].sort();

  return <>
    <PageHeader title="Enquiries" description="Manage website enquiries, status, remarks and replies."
      actions={<><Button variant="outline" size="sm" disabled={busy || !!operation} onClick={() => setRefresh((n) => n + 1)}><RefreshCw className={busy ? "animate-spin" : ""} /> <span className="max-sm:sr-only">Refresh</span></Button><Button variant="outline" size="sm" disabled={!data || busy || !!operation} onClick={() => exportCsv("all")}><Download /> <span className="max-sm:sr-only">Export all CSV</span></Button></>} />
    <div className="grid gap-3 sm:gap-4">
      <LeadAlerts />
      <div className="flex gap-2 overflow-x-auto p-0.5 sm:grid sm:grid-cols-5 sm:gap-3" aria-label="Enquiry totals">{(["all", ...ENQUIRY_STATUSES] as const).map((key) => <button key={key} type="button" disabled={!!operation} onClick={() => changeFilters(filters, key)} aria-pressed={status === key} className={`shrink-0 rounded-xl border bg-card px-3 py-1.5 text-left max-sm:flex max-sm:items-center max-sm:gap-1.5 max-sm:rounded-full sm:p-4 transition-colors hover:bg-muted/50 disabled:opacity-60 ${status === key ? "border-primary ring-1 ring-primary" : ""}`}><span className="block text-xs text-muted-foreground sm:text-sm">{key === "all" ? "All enquiries" : enquiryStatusLabels[key]}</span><span className="block text-sm font-semibold tabular-nums sm:mt-1 sm:text-2xl">{data ? data.counts[key === "all" ? "total" : key] : "—"}</span></button>)}</div>
      <EnquiryFilters value={draftFilters} onChange={setDraftFilters} onApply={() => changeFilters(draftFilters)} onClear={() => { setDraftFilters(emptyEnquiryFilters); changeFilters(emptyEnquiryFilters, "all"); }} services={serviceOptions} disabled={!!operation} hasFilters={hasFilters || pendingFilters} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-3"><div className="grid gap-1.5"><Label htmlFor="enquiries-sort" className="max-sm:sr-only">Sort enquiries</Label><select id="enquiries-sort" value={sort} disabled={!!operation} onChange={(e) => { setSort(e.target.value as Sort); setPage(1); }} className={enquirySelectClass}><option value="newest">Newest received</option><option value="oldest">Oldest received</option><option value="updated">Recently updated</option></select></div><div className="grid gap-1.5 max-sm:hidden"><Label htmlFor="enquiries-page-size">Rows per page</Label><select id="enquiries-page-size" value={pageSize} disabled={!!operation} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }} className={enquirySelectClass}>{[25, 50, 100].map((size) => <option key={size}>{size}</option>)}</select></div></div>
        <Button variant="outline" size="sm" disabled={!data?.total || busy || !!operation} onClick={() => exportCsv("filtered")}><Download /> Export<span className="max-sm:sr-only"> filtered CSV</span></Button>
      </div>
      {pendingFilters && <p className="text-xs text-muted-foreground">Press Search to apply your filter changes. Exports use the applied filters.</p>}
      {selectedIds.length > 0 && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3"><p className="text-sm font-medium">{selectedIds.length} selected (up to 100)</p><Button size="sm" variant="ghost" disabled={!!operation} onClick={() => setSelection({})}>Clear selection</Button><Button size="sm" variant="outline" disabled={busy || !!operation} onClick={() => exportCsv("selected")}><Download /> Export selected CSV</Button><div className="flex min-w-0 flex-wrap items-center gap-2"><Label htmlFor="enquiries-bulk-status">Set status</Label><select id="enquiries-bulk-status" value={bulkStatus} disabled={!!operation} onChange={(e) => setBulkStatus(e.target.value as EnquiryStatus)} className={`${enquirySelectClass} w-auto`}>{Object.entries(enquiryStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><Button size="sm" disabled={busy || !!operation} onClick={updateSelected}>{operation === "bulk" && <Loader2 className="animate-spin" />} Update selected</Button></div></div>}
      {error && <Alert variant="destructive"><CircleAlert /><AlertTitle>{error}</AlertTitle><AlertDescription><Button variant="outline" size="sm" className="mt-2" disabled={!!operation} onClick={() => setRefresh((n) => n + 1)}>Refresh list</Button></AlertDescription></Alert>}
      {notice && <Alert><CircleCheck /><AlertTitle>{notice}</AlertTitle></Alert>}
      {!!bulkErrors.length && <Alert variant="destructive"><CircleAlert /><AlertTitle>Some enquiries were not changed</AlertTitle><AlertDescription><ul className="grid gap-2">{bulkErrors.map((item) => <li key={item.id}><a href={hashOf({ page: "enquiries", id: item.id })} onClick={(e) => { e.preventDefault(); navigate({ page: "enquiries", id: item.id }); }} className="underline">Enquiry {item.id.slice(0, 8)}</a>: {item.error}</li>)}</ul></AlertDescription></Alert>}
      {operation === "export" && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Preparing CSV download…</p>}
      {busy && !data && <Spinner label="Loading enquiries…" />}
      {data && <Card className="overflow-hidden py-0" aria-busy={busy}>
        {/* On a phone each row is a card: the status sits below the contact. */}
        <Table className="max-sm:block"><TableHeader className="max-sm:block"><TableRow className="max-sm:grid max-sm:grid-cols-[2.25rem_minmax(0,1fr)] max-sm:items-center"><TableHead className="w-10 max-sm:pt-2"><Checkbox checked={allPageSelected ? true : somePageSelected ? "indeterminate" : false} disabled={busy || !!operation || !data.items.length} onCheckedChange={(checked) => selectPage(checked === true)} aria-label="Select all on this page" /></TableHead><TableHead className="w-full max-sm:pt-2">Contact</TableHead><TableHead className="max-xl:hidden">Requirement</TableHead><TableHead className="max-md:hidden">Source</TableHead><TableHead className="max-sm:hidden">Status</TableHead><TableHead className="max-sm:hidden">Received (IST)</TableHead></TableRow></TableHeader>
          <TableBody className="max-sm:block">{data.items.map((item) => <TableRow key={item.id} className="max-sm:relative max-sm:grid max-sm:grid-cols-[2.25rem_minmax(0,1fr)]" data-state={selection[item.id] ? "selected" : undefined}>
            <TableCell className="max-sm:pt-3"><Checkbox checked={!!selection[item.id]} disabled={busy || !!operation} onCheckedChange={(checked) => selectOne(item.id, item.updatedAt, checked === true)} aria-label={`Select ${item.data.name}`} /></TableCell>
            <TableCell className="max-w-0 min-w-36 whitespace-normal max-sm:max-w-none"><a href={hashOf({ page: "enquiries", id: item.id })} onClick={(e) => { e.preventDefault(); navigate({ page: "enquiries", id: item.id }); }} className="block break-words font-medium text-primary hover:underline max-sm:pr-32">{item.data.name}</a><p className="mt-0.5 break-words max-sm:pr-32 text-xs text-muted-foreground">{item.data.company || item.data.phone}</p><p className="mt-0.5 text-xs text-muted-foreground">{item.data.city}<span className="xl:hidden"> · {item.data.service || "General enquiry"}</span><span className="md:hidden"> · {item.source}</span><span className="sm:hidden"> · {enquiryDateTime(item.receivedAt)}</span></p>{item.replyCount > 0 && <p className="mt-1 text-xs text-muted-foreground">{item.replyCount} {item.replyCount === 1 ? "reply" : "replies"}</p>}
              {remark?.id === item.id ? <form className="mt-2 grid max-w-lg gap-2" onSubmit={(e) => { e.preventDefault(); saveRow(item, { notes: remark.text }); }}>
                <Textarea autoFocus value={remark.text} disabled={operation === "save"} onChange={(e) => setRemark({ id: item.id, text: e.target.value })} maxLength={5000} rows={3} aria-label={`Remarks for ${item.data.name}`} placeholder="Record calls, requirements and next steps…" />
                <div className="flex flex-wrap gap-2"><Button type="submit" size="sm" disabled={operation === "save" || remark.text.trim() === item.notes}>{operation === "save" && <Loader2 className="animate-spin" />} Save</Button><Button type="button" size="sm" variant="ghost" disabled={operation === "save"} onClick={() => { setRemark(null); setOperation(null); }}>Cancel</Button></div>
              </form> : <>
                <div className="mt-2 flex flex-wrap gap-1.5 sm:gap-2"><ContactButtons data={item.data} /><Button size="sm" variant="outline" className="max-sm:px-2 max-sm:text-xs" disabled={busy || !!operation} aria-label={`${item.notes ? "Edit" : "Add"} remarks for ${item.data.name}`} onClick={() => { setRemark({ id: item.id, text: item.notes }); setOperation("remark"); setNotice(""); }}><Pencil /> <span className="max-sm:hidden">{item.notes ? "Edit" : "Add"}</span> <span className="max-sm:capitalize">remarks</span></Button></div>
                {item.notes && <p className="mt-1 line-clamp-3 text-xs break-words whitespace-pre-wrap text-muted-foreground">{item.notes}</p>}
              </>}</TableCell>
            <TableCell className="max-w-64 whitespace-normal text-sm max-xl:hidden xl:min-w-60">{item.data.service || "General enquiry"}{item.data.staffRequired && <p className="mt-1 text-xs text-muted-foreground">Staff required: {item.data.staffRequired}</p>}</TableCell><TableCell className="text-sm max-md:hidden"><EnquirySource value={item.source} /></TableCell><TableCell className="max-sm:absolute max-sm:top-2 max-sm:right-2 max-sm:p-0"><select value={item.status} disabled={busy || !!operation} onChange={(e) => saveRow(item, { status: e.target.value as EnquiryStatus })} aria-label={`Status of ${item.data.name}`} className={`h-8 field-sizing-content rounded-md border px-2 text-xs font-medium ${enquiryStatusClass[item.status]}`}>{Object.entries(enquiryStatusLabels).map(([value, label]) => <option key={value} value={value} className="bg-background text-foreground">{label}</option>)}</select></TableCell><TableCell className="text-xs whitespace-nowrap text-muted-foreground max-sm:hidden">{enquiryDateTime(item.receivedAt)}</TableCell>
          </TableRow>)}{!data.items.length && <TableRow className="max-sm:block"><TableCell colSpan={6} className="py-12 max-sm:block max-sm:whitespace-normal text-center"><Inbox className="mx-auto mb-3 size-7 text-muted-foreground" /><p className="font-medium">{hasFilters ? "No matching enquiries" : "No enquiries yet"}</p><p className="mt-1 text-sm text-muted-foreground">{hasFilters ? "Try a different search, date range or status." : "New submissions from the website will appear here."}</p></TableCell></TableRow>}</TableBody>
        </Table>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm"><p className="text-muted-foreground">{data.total} {data.total === 1 ? "enquiry" : "enquiries"}{busy ? " · Updating…" : ` · Page ${data.page} of ${pages}`}</p><div className="flex gap-2"><Button variant="outline" size="sm" disabled={busy || !!operation || data.page <= 1} onClick={() => setPage(data.page - 1)}><ChevronLeft /> Previous</Button><Button variant="outline" size="sm" disabled={busy || !!operation || data.page >= pages} onClick={() => setPage(data.page + 1)}>Next <ChevronRight /></Button></div></div>
      </Card>}
    </div>
  </>;
}
