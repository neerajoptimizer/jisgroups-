import type { Enquiry } from "@/lib/enquiries";

export const replyTemplates = [
  { id: "acknowledgement", label: "Acknowledge enquiry" },
  { id: "details", label: "Request site details" },
  { id: "follow-up", label: "Follow up" },
] as const;

export type ReplyTemplate = (typeof replyTemplates)[number]["id"];

/** Templates remain editable and never claim a quote, visit or deployment is confirmed. */
export function enquiryReplyTemplate(id: ReplyTemplate, enquiry: Enquiry) {
  const { name, service, city, staffRequired } = enquiry.data;
  const greeting = `Hi ${name},`;
  const subject = (service ? `Your ${service} enquiry with JIS Group` : "Your enquiry with JIS Group").slice(0, 160);
  const signoff = "Regards,\nJIS Group";
  if (id === "details") {
    const details = [
      city ? `Site address in ${city}` : "Site address and city",
      ...(staffRequired ? [] : ["Number of staff required"]),
      "Required roles and shift timings",
      "Preferred start date",
    ];
    return { subject, body: `${greeting}\n\nThank you for your enquiry. To understand your requirements, please share:\n\n${details.map((detail) => `- ${detail}`).join("\n")}\n\n${signoff}` };
  }
  if (id === "follow-up") return {
    subject,
    body: `${greeting}\n\nI am following up on your${service ? ` ${service}` : ""} enquiry. Please let us know if you still need support, or share a convenient time for a call to discuss your requirements.\n\n${signoff}`,
  };
  return {
    subject,
    body: `${greeting}\n\nThank you for contacting JIS Group${service ? ` about ${service}` : ""}. We have received your enquiry and will review your requirements.\n\nPlease reply with any additional details or a convenient time for a call.\n\n${signoff}`,
  };
}

export function enquiryEmailHref(email: string, subject: string, body: string) {
  if (!/^[^\s@<>"\r\n]+@[^\s@<>"\r\n]+\.[^\s@<>"\r\n]+$/.test(email)) return undefined;
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function enquiryWhatsAppHref(phone: string, body: string) {
  let digits = phone.replace(/\D/g, "");
  // Website enquiries use Indian numbers; international numbers retain their country code.
  if (/^[6-9]\d{9}$/.test(digits)) digits = `91${digits}`;
  else if (!/^91[6-9]\d{9}$/.test(digits) && !/^\s*\+/.test(phone)) return undefined;
  if (!/^[1-9]\d{9,14}$/.test(digits)) return undefined;
  return `https://wa.me/${digits}?text=${encodeURIComponent(body)}`;
}
