import { MessageCircle, Phone } from "lucide-react";
import { enquiryReplyRecipient, type EnquiryData } from "@/lib/enquiries";
import { Button } from "@/components/ui/button";

/** One tap to call or open WhatsApp; nothing is sent or recorded. */
export function ContactButtons({ data }: { data: EnquiryData }) {
  const phone = data.phone.replace(/[^0-9+]/g, "");
  const whatsapp = enquiryReplyRecipient(data, "whatsapp");
  const compact = "max-sm:px-2 max-sm:text-xs";
  return <>
    {/^\+?[0-9]{7,15}$/.test(phone) && <Button size="sm" variant="outline" asChild><a href={`tel:${phone}`} aria-label={`Call ${data.name}`} className={compact}><Phone /> Call</a></Button>}
    {whatsapp && <Button size="sm" variant="outline" asChild><a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${data.name}`} className={`text-green-700 ${compact}`}><MessageCircle /> WhatsApp</a></Button>}
  </>;
}
