"use client";

import { useEffect, useState } from "react";
import { CircleAlert, CircleCheck, Copy, ExternalLink, Loader2, Mail, MessageSquare, Plus, RefreshCw, Save, Send } from "lucide-react";
import type { Enquiry, EnquiryReply } from "@/lib/enquiries";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "./client";
import { useAdmin } from "./context";
import { enquirySelectClass } from "./EnquiryFilters";
import { enquiryDateTime } from "./enquiry-display";
import { enquiryEmailHref, enquiryReplyTemplate, enquiryWhatsAppHref, replyTemplates, type ReplyTemplate } from "./enquiry-templates";

export type ReplyDelivery = { mode: "preview" | "email" | "unconfigured"; from?: string };
export type EnquiryDetailResult = { enquiry: Enquiry; replyDelivery: ReplyDelivery };
const replyLabels: Record<EnquiryReply["status"], string> = {
  draft: "Draft", sending: "Sending", sent: "Sent by email", failed: "Failed", unknown: "Delivery unknown", recorded: "Recorded as sent externally",
};

export function EnquiryReplyPanel({ enquiry, delivery, disabled, onUpdated, onDirtyChange, onBusyChange }: {
  enquiry: Enquiry;
  delivery: ReplyDelivery;
  disabled: boolean;
  onUpdated: (result: EnquiryDetailResult) => void;
  onDirtyChange: (dirty: boolean) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { sessionExpired } = useAdmin();
  const [initial] = useState(() => [...(enquiry.replies || [])].filter((reply) => reply.status === "draft").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]);
  const [replyId, setReplyId] = useState(() => initial?.id || crypto.randomUUID());
  const [base, setBase] = useState<EnquiryReply | undefined>(initial);
  const [channel, setChannel] = useState<EnquiryReply["channel"]>(initial?.channel || (enquiry.data.email ? "email" : "whatsapp"));
  const [subject, setSubject] = useState(initial?.subject || "");
  const [message, setMessage] = useState(initial?.message || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState(false);
  const [reviewSend, setReviewSend] = useState(false);
  const isAttempt = !!base && base.status !== "draft";
  const dirty = !isAttempt && (subject !== (base?.subject || "") || message !== (base?.message || "") || (!!base && channel !== base.channel));
  const locked = disabled || busy;
  const emailHref = enquiryEmailHref(enquiry.data.email || "", subject, message);
  const whatsappHref = enquiryWhatsAppHref(enquiry.data.phone, message);
  const hasRecipient = channel === "email" ? !!enquiry.data.email : !!enquiry.data.phone;
  const canSave = !locked && !isAttempt && !!message.trim() && hasRecipient && (channel !== "email" || !!subject.trim());
  const savedDraft = base?.status === "draft" && !dirty;
  const replies = [...(enquiry.replies || [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  useEffect(() => { onDirtyChange(dirty); return () => onDirtyChange(false); }, [dirty, onDirtyChange]);
  useEffect(() => { onBusyChange(busy); return () => onBusyChange(false); }, [busy, onBusyChange]);

  function loadEditor(reply?: EnquiryReply, copy = false) {
    if (locked) return;
    if (dirty && !confirm("Replace the unsaved reply? Save this draft first if you want to keep it.")) return;
    setReplyId(copy || !reply ? crypto.randomUUID() : reply.id); setBase(copy ? undefined : reply);
    setChannel(reply?.channel || (enquiry.data.email ? "email" : "whatsapp")); setSubject(reply?.subject || ""); setMessage(reply?.message || "");
    setError(""); setNotice(""); setConflict(false); setReviewSend(false);
  }
  function applyTemplate(value: string) {
    if (!value || locked || isAttempt) return;
    if ((subject || message) && !confirm("Replace this reply text with the selected template?")) return;
    const template = enquiryReplyTemplate(value as ReplyTemplate, enquiry);
    setSubject(template.subject); setMessage(template.body); setReviewSend(false); setNotice("");
  }

  async function save(action: "draft" | "send" | "record") {
    if (!canSave) return;
    if (action === "send" && (delivery.mode !== "email" || channel !== "email")) return;
    if (action === "record" && (!savedDraft || !confirm("Record this reply as sent externally? Continue only if you have already sent this exact message using your email app or WhatsApp. This action does not send anything."))) return;
    setBusy(true); setError(""); setNotice(""); setConflict(false);
    try {
      const result = await api<EnquiryDetailResult>("/enquiry/reply", { id: enquiry.id, replyId, action, channel, subject, message, ...(base ? { updatedAt: base.updatedAt } : {}) });
      const reply = result.enquiry.replies.find((item) => item.id === replyId);
      onUpdated(result);
      if (!reply) throw new Error("The saved reply could not be found. Reload reply history before continuing.");
      setBase(reply); setChannel(reply.channel); setSubject(reply.subject); setMessage(reply.message); setReviewSend(false);
      if (reply.status === "draft") setNotice("Reply draft saved. Nothing has been sent.");
      else if (reply.status === "recorded") setNotice("Recorded as sent externally. The admin did not send a message.");
      else if (reply.status === "sent") setNotice("Email sent. The reply is saved in the history below.");
      else if (reply.status === "failed") setError(reply.error || "The email could not be sent. Review the attempt below before creating another draft.");
      else if (reply.status === "unknown" || reply.status === "sending") setError("Delivery is not confirmed. Reload reply history and check delivery before creating another attempt.");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) sessionExpired();
      setConflict(e instanceof ApiError && e.status === 409);
      setError(e instanceof Error ? e.message : "Could not save the reply.");
    } finally { setBusy(false); }
  }

  async function reloadHistory() {
    if (locked || (dirty && !confirm("Reload the latest reply? Your unsaved reply text will be replaced; internal notes will stay as you typed them."))) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<EnquiryDetailResult>(`/enquiry?id=${encodeURIComponent(enquiry.id)}`);
      onUpdated(result);
      const reply = result.enquiry.replies.find((item) => item.id === replyId);
      setBase(reply); setChannel(reply?.channel || (enquiry.data.email ? "email" : "whatsapp")); setSubject(reply?.subject || ""); setMessage(reply?.message || "");
      setConflict(false); setReviewSend(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) sessionExpired();
      setError(e instanceof Error ? e.message : "Could not reload reply history.");
    } finally { setBusy(false); }
  }

  return <div className="grid min-w-0 gap-4 lg:col-span-5">
    <Card><CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle>Reply to enquiry</CardTitle><CardDescription className="mt-2">{delivery.mode === "email" ? `Email replies can be sent from ${delivery.from || "the configured business email"}.` : delivery.mode === "preview" ? "Local preview: save drafts here, then use your email app or WhatsApp to send." : "Email sending is not configured. Save drafts and use your email app or WhatsApp."}</CardDescription></div><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={locked} onClick={() => loadEditor()}><Plus /> New reply</Button><Button size="sm" variant="outline" disabled={locked} onClick={reloadHistory}><RefreshCw /> Reload reply history</Button></div></div></CardHeader><CardContent className="grid gap-4">
      {error && <Alert variant="destructive"><CircleAlert /><AlertTitle>{error}</AlertTitle><AlertDescription>{conflict ? "Your reply text is still here. Reload reply history to see the latest saved version." : "If a send request was interrupted, check reply history before starting a new attempt."}</AlertDescription></Alert>}
      {notice && !dirty && <Alert><CircleCheck /><AlertTitle>{notice}</AlertTitle></Alert>}
      {isAttempt && <Alert><CircleAlert /><AlertTitle>This reply is {replyLabels[base.status].toLowerCase()} and cannot be edited.</AlertTitle><AlertDescription>Use New reply or copy an earlier message into a new draft. For uncertain delivery, check your email provider or the recipient before sending again.</AlertDescription></Alert>}
      <fieldset disabled={locked || isAttempt} className="grid min-w-0 gap-4" aria-busy={busy}>
        <div className="grid gap-4 md:grid-cols-3"><div className="grid gap-2"><Label htmlFor="reply-channel">Reply channel</Label><select id="reply-channel" value={channel} onChange={(e) => { setChannel(e.target.value as EnquiryReply["channel"]); setReviewSend(false); }} className={enquirySelectClass}><option value="email" disabled={!enquiry.data.email}>Email{!enquiry.data.email ? " (not provided)" : ""}</option><option value="whatsapp">WhatsApp</option></select></div><div className="grid gap-2 md:col-span-2"><Label htmlFor="reply-template">Reply template</Label><select id="reply-template" value="" onChange={(e) => applyTemplate(e.target.value)} className={enquirySelectClass}><option value="">Choose a template (optional)</option>{replyTemplates.map((template) => <option key={template.id} value={template.id}>{template.label}</option>)}</select></div></div>
        <p className="break-words text-sm"><span className="text-muted-foreground">To: </span>{channel === "email" ? enquiry.data.email || "No email address provided" : enquiry.data.phone}</p>
        <div className="grid gap-2"><Label htmlFor="reply-subject">Subject{channel === "whatsapp" ? " (internal reference)" : ""}</Label><Input id="reply-subject" value={subject} maxLength={160} onChange={(e) => { setSubject(e.target.value); setReviewSend(false); }} placeholder="Your enquiry with JIS Group" /><p className="text-xs text-muted-foreground">{subject.length}/160 characters</p></div>
        <div className="grid gap-2"><Label htmlFor="reply-message">Reply message</Label><Textarea id="reply-message" rows={8} value={message} maxLength={5000} onChange={(e) => { setMessage(e.target.value); setReviewSend(false); }} placeholder="Write your reply…" /><p className="text-xs text-muted-foreground">{message.length}/5000 characters. Review the text before sending.</p></div>
        <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={!canSave || (!!base && !dirty)} onClick={() => save("draft")}>{busy ? <Loader2 className="animate-spin" /> : <Save />} Save reply draft</Button>{delivery.mode === "email" && channel === "email" && <Button type="button" disabled={!canSave} onClick={() => setReviewSend(true)}><Mail /> Review email</Button>}</div>
      </fieldset>
      {reviewSend && !isAttempt && <div className="grid gap-3 rounded-xl border bg-muted/40 p-4"><h3 className="font-semibold">Review email before sending</h3><p className="break-words text-sm">To: {enquiry.data.email}</p><p className="break-words text-sm font-medium">{subject}</p><p className="text-sm whitespace-pre-wrap break-words">{message}</p><div className="flex flex-wrap gap-2"><Button disabled={!canSave} onClick={() => save("send")}>{busy ? <Loader2 className="animate-spin" /> : <Send />} Send email</Button><Button variant="ghost" disabled={locked} onClick={() => setReviewSend(false)}>Cancel</Button></div></div>}
      {!isAttempt && <div className="grid gap-3 border-t pt-4"><h3 className="text-sm font-medium">Send using another app</h3><p className="text-xs text-muted-foreground">Save your draft first. Opening an app only prepares the message; it does not send it or mark this enquiry as contacted.</p><div className="flex flex-wrap gap-2">{savedDraft && (channel === "email" ? emailHref : whatsappHref) ? <Button variant="outline" size="sm" asChild disabled={locked}><a href={channel === "email" ? emailHref : whatsappHref} target={channel === "whatsapp" ? "_blank" : undefined} rel="noopener noreferrer" onClick={(e) => { if (locked) e.preventDefault(); }}>{channel === "email" ? <Mail /> : <MessageSquare />}{channel === "email" ? "Open email app" : "Open WhatsApp"}<ExternalLink /></a></Button> : <Button variant="outline" size="sm" disabled>{channel === "email" ? <Mail /> : <MessageSquare />}{channel === "email" ? "Open email app" : "Open WhatsApp"}</Button>}<Button size="sm" variant="outline" disabled={locked || !savedDraft} onClick={() => save("record")}><CircleCheck /> Record as sent externally</Button></div>{channel === "whatsapp" && !whatsappHref && <p className="text-xs text-amber-800">WhatsApp needs an Indian mobile number or an international number with a + country code. You can still save a draft.</p>}</div>}
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Reply history</CardTitle><CardDescription>Saved drafts, delivery attempts and manually recorded messages. No message is marked sent just because a composer was opened.</CardDescription></CardHeader><CardContent>
      {!replies.length ? <p className="text-sm text-muted-foreground">No replies yet. Save a draft to start.</p> : <ul className="grid gap-3">{replies.map((reply) => <li key={reply.id} className="min-w-0 rounded-lg border p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{replyLabels[reply.status]}</Badge><span className="text-xs text-muted-foreground">{reply.channel === "email" ? "Email" : "WhatsApp"} · {enquiryDateTime(reply.updatedAt)} IST</span></div><div className="flex gap-2">{reply.status === "draft" && <Button size="sm" variant="ghost" disabled={locked} onClick={() => loadEditor(reply)}>Edit draft</Button>}<Button size="sm" variant="ghost" disabled={locked} onClick={() => loadEditor(reply, true)}><Copy /> Copy to new draft</Button></div></div><p className="mt-2 break-words text-xs text-muted-foreground">To {reply.to} · By {reply.author}</p><details className="mt-3"><summary className="cursor-pointer break-words text-sm font-medium">{reply.subject || "View message"}</summary><p className="mt-3 text-sm whitespace-pre-wrap break-words">{reply.message}</p></details>{reply.error && <p className="mt-3 text-xs text-destructive">{reply.error}</p>}</li>)}</ul>}
    </CardContent></Card>
  </div>;
}
