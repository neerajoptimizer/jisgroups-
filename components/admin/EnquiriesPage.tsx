"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, CircleAlert, CircleCheck, ExternalLink, Inbox, Loader2, Mail, Phone, RefreshCw, Save } from "lucide-react";
import { AD_CLICK_KEYS } from "@/lib/ad-click";
import type { Enquiry, EnquiryStatus, LeadStage } from "@/lib/enquiries";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "./client";
import { useAdmin, useUnsavedChanges } from "./context";
import { PageHeader } from "./fields";
import { Spinner } from "./AdminApp";
import { EnquiriesList } from "./EnquiriesList";
import { ContactButtons } from "./ContactButtons";
import { EnquiryReplyPanel, type EnquiryDetailResult, type ReplyDelivery } from "./EnquiryReplyPanel";
import { EnquirySource, EnquiryStatusBadge, enquiryStatusLabels, enquiryDateTime } from "./enquiry-display";

const stageLabels: Record<LeadStage, string> = {
  qualified_at: "First qualified (IST)",
  converted_at: "First won (IST)",
  not_qualified_at: "First not qualified (IST)",
};

export function EnquiriesPage({ id }: { id?: string }) {
  const { isAdmin, enquiriesEnabled } = useAdmin();
  if (!isAdmin) return <p>Only administrators can access enquiries.</p>;
  if (!enquiriesEnabled) return (
    <Alert>
      <Inbox />
      <AlertTitle>The enquiries inbox is not configured on this server.</AlertTitle>
      <AlertDescription>Configure persistent enquiry storage in the API, then sign in again. Website content publishing is not required.</AlertDescription>
    </Alert>
  );
  return id ? <EnquiryDetail id={id} /> : <EnquiriesList />;
}

function EnquiryDetail({ id }: { id: string }) {
  const { navigate, sessionExpired } = useAdmin();
  const [enquiry, setEnquiry] = useState<Enquiry | null>(null);
  const [status, setStatus] = useState<EnquiryStatus>("new");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState("");
  const [replyDelivery, setReplyDelivery] = useState<ReplyDelivery>({ mode: "unconfigured" });
  const [replyDirty, setReplyDirty] = useState(false);
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyReset, setReplyReset] = useState(0);
  const dirty = !!enquiry && (status !== enquiry.status || notes !== enquiry.notes);
  useUnsavedChanges(dirty || replyDirty || replyBusy);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setNotice("");
    api<EnquiryDetailResult>(`/enquiry?id=${encodeURIComponent(id)}`)
      .then(({ enquiry: item, replyDelivery: delivery }) => {
        if (!active) return;
        setEnquiry(item); setStatus(item.status); setNotes(item.notes); setConflict(false);
        setReplyDelivery(delivery || { mode: "unconfigured" }); setReplyReset((n) => n + 1); setReplyDirty(false);
      })
      .catch((e: ApiError) => {
        if (!active) return;
        if (e.status === 401) sessionExpired();
        setError(e.message);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, refresh, sessionExpired]);

  const reload = () => {
    if (replyBusy || saving) return;
    if ((dirty || replyDirty) && !confirm("Reload this enquiry? Your unsaved status, remarks and reply text will be replaced by the latest saved version.")) return;
    setRefresh((n) => n + 1);
  };
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!enquiry || saving || loading || replyBusy || !dirty) return;
    setSaving(true); setError(""); setNotice(""); setConflict(false);
    try {
      const result = await api<{ enquiry: Enquiry }>("/enquiry", { id, status, notes, updatedAt: enquiry.updatedAt });
      setEnquiry(result.enquiry); setStatus(result.enquiry.status); setNotes(result.enquiry.notes);
      setNotice("Status and remarks saved.");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) sessionExpired();
      setConflict(e instanceof ApiError && e.status === 409);
      setError(e instanceof Error ? e.message : "Could not save the enquiry.");
    } finally { setSaving(false); }
  }

  function replyUpdated(result: EnquiryDetailResult) {
    // A reply can change the saved enquiry status/version. Preserve any follow-up edits
    // that the admin has already typed while adopting the new server version.
    setStatus((value) => value === enquiry?.status ? result.enquiry.status : value);
    setNotes((value) => value === enquiry?.notes ? result.enquiry.notes : value);
    setEnquiry(result.enquiry); setReplyDelivery(result.replyDelivery); setNotice("");
  }

  const phone = enquiry?.data.phone.replace(/[^0-9+]/g, "") || "";
  const phoneHref = /^\+?[0-9]{7,15}$/.test(phone) ? `tel:${phone}` : undefined;
  const email = enquiry?.data.email || "";
  const emailHref = /^[^\s@<>"\r\n]+@[^\s@<>"\r\n]+\.[^\s@<>"\r\n]+$/.test(email) ? `mailto:${encodeURIComponent(email)}` : undefined;
  const page = enquiry?.data.page || "";
  const pageHref = /^\/(?!\/)[a-z0-9/_-]*$/i.test(page) ? page : undefined;
  const notification: Record<Enquiry["notification"], string> = {
    pending: "Notification pending. The enquiry is stored in this inbox.",
    sent: "Notification sent.",
    failed: "Notification failed. The enquiry is safely stored in this inbox.",
    disabled: "Notifications are disabled. The enquiry is stored in this inbox.",
  };

  return (
    <>
      <PageHeader title={enquiry ? enquiry.data.company || enquiry.data.name : "Enquiry details"}
        description={enquiry ? `Received ${enquiryDateTime(enquiry.receivedAt)} IST` : undefined}
        status={enquiry && <EnquiryStatusBadge value={enquiry.status} />}
        actions={<>{enquiry && <ContactButtons data={enquiry.data} />}<Button variant="ghost" size="sm" onClick={() => navigate({ page: "enquiries" })}><ArrowLeft /> <span className="max-sm:sr-only">Enquiries</span></Button><Button variant="outline" size="sm" disabled={loading || saving || replyBusy} onClick={reload}><RefreshCw /> <span className="max-sm:sr-only">Reload latest</span></Button></>} />
      <div className="grid gap-4">
        {error && <Alert variant="destructive"><CircleAlert /><AlertTitle>{error}</AlertTitle><AlertDescription>{conflict && <p>Your edits are still here. Reload the latest version before saving again.</p>}<Button variant="outline" size="sm" className="mt-2" disabled={loading || saving} onClick={reload}>{conflict ? "Reload latest" : "Try again"}</Button></AlertDescription></Alert>}
        {notice && !dirty && <Alert className="border-green-200 bg-green-50 text-green-900"><CircleCheck /><AlertTitle>{notice}</AlertTitle></Alert>}
        {loading && !enquiry && <Spinner label="Loading enquiry…" />}
        {enquiry && <div className="grid items-start gap-4 lg:grid-cols-5">
          <div className="grid min-w-0 gap-4 lg:col-span-3">
            <Card><CardHeader><CardTitle>Contact & requirement</CardTitle></CardHeader><CardContent>
              <dl className="grid grid-cols-2 gap-3 sm:gap-4">
                <Detail label="Name">{enquiry.data.name}</Detail><Detail label="Company">{enquiry.data.company || "—"}</Detail>
                <Detail label="Phone">{phoneHref ? <a href={phoneHref} className="inline-flex items-center gap-2 text-primary hover:underline"><Phone className="size-4 shrink-0" />{enquiry.data.phone}</a> : enquiry.data.phone}</Detail>
                <Detail label="Work email">{emailHref ? <a href={emailHref} className="inline-flex items-start gap-2 break-all text-primary hover:underline"><Mail className="mt-0.5 size-4 shrink-0" />{email}</a> : email || "—"}</Detail>
                <Detail label="City">{enquiry.data.city}</Detail><Detail label="Staff required">{enquiry.data.staffRequired || "—"}</Detail>
                <Detail label="Service">{enquiry.data.service || "General enquiry"}</Detail>
              </dl>
              {enquiry.data.message && <div className="mt-6 border-t pt-4"><h3 className="text-sm font-medium">Message</h3><p className="mt-2 text-sm whitespace-pre-wrap break-words text-muted-foreground">{enquiry.data.message}</p></div>}
            </CardContent></Card>
            <Card><CardHeader><CardTitle>Submission details</CardTitle></CardHeader><CardContent><dl className="grid grid-cols-2 gap-3 sm:gap-4">
              <Detail label="Source"><EnquirySource value={enquiry.source} /></Detail><Detail label="Form">{enquiry.data.source || "Website"}</Detail>
              <Detail label="Page">{pageHref ? <a href={pageHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1 text-primary hover:underline">{page}<ExternalLink className="mt-0.5 size-3.5 shrink-0" /></a> : page || "—"}</Detail>
              <Detail label="Received (IST)">{enquiryDateTime(enquiry.receivedAt)}</Detail><Detail label="Last updated (IST)">{enquiryDateTime(enquiry.updatedAt)}</Detail>
              {(Object.entries(stageLabels) as [LeadStage, string][]).map(([stage, label]) => enquiry[stage] && <Detail key={stage} label={label}>{enquiryDateTime(enquiry[stage])}</Detail>)}
              {AD_CLICK_KEYS.map((key) => enquiry[key] && <Detail key={key} label={`Click ID (${key})`}><span className="font-mono text-xs break-all">{enquiry[key]}</span></Detail>)}
            </dl><p className="mt-5 border-t pt-4 text-xs text-muted-foreground">{notification[enquiry.notification]}</p></CardContent></Card>
          </div>
          <Card className="max-lg:order-first lg:col-span-2"><CardHeader><CardTitle>Follow-up</CardTitle></CardHeader><CardContent>
            <form onSubmit={save}>
              <fieldset disabled={saving || loading || replyBusy} className="grid min-w-0 gap-4" aria-busy={saving}>
                <div className="grid gap-2"><Label htmlFor="enquiry-status">Status</Label><select id="enquiry-status" value={status} onChange={(e) => setStatus(e.target.value as EnquiryStatus)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs">{Object.entries(enquiryStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
                <div className="grid gap-2"><Label htmlFor="enquiry-notes">Remarks</Label><Textarea id="enquiry-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000} rows={7} placeholder="Record calls, requirements and next steps…" /><p className="text-xs text-muted-foreground">Visible only in the admin inbox. {notes.length}/5000 characters.</p></div>
                <Button type="submit" disabled={!dirty || saving || loading || replyBusy}>{saving ? <Loader2 className="animate-spin" /> : <Save />} Save changes</Button>
              </fieldset>
            </form>
          </CardContent></Card>
          <EnquiryReplyPanel key={replyReset} enquiry={enquiry} delivery={replyDelivery} disabled={saving || loading} onUpdated={replyUpdated} onDirtyChange={setReplyDirty} onBusyChange={setReplyBusy} />
        </div>}
      </div>
    </>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm">{children}</dd></div>;
}
