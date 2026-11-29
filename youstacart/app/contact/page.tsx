import type { Metadata } from "next";
import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { SITE } from "@/lib/data";
import { PageHero } from "@/components/ui";
import SimpleForm from "@/components/SimpleForm";

export const metadata: Metadata = { title: "Contact Us", description: "Get in touch with YouStaCart customer support." };

export default function Contact() {
  return (
    <>
      <PageHero title="Contact Us" sub="We're here to help — reach out any time." />
      <div className="container-x grid gap-6 py-10 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-3">
          {[[Phone, "Call us", SITE.phone], [Mail, "Email", SITE.email], [MapPin, "Head Office", SITE.address], [Clock, "Support Hours", "Mon–Sat, 9:00 AM – 9:00 PM"]].map(([I, t, d]) => {
            const Icon = I as typeof Phone;
            return (
              <div key={t as string} className="card flex gap-4 p-5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600"><Icon size={20} /></span>
                <div><p className="font-bold text-ink">{t as string}</p><p className="text-sm text-slate-600">{d as string}</p></div>
              </div>
            );
          })}
        </div>
        <div className="card p-6 md:p-8">
          <h2 className="mb-4 text-xl font-bold text-ink">Send us a message</h2>
          <SimpleForm button="Send Message" success="Thanks! Our support team will get back to you within 24 hours.">
            <input required className="input" placeholder="Your name *" />
            <input required type="email" className="input" placeholder="Email *" />
            <input className="input" placeholder="Phone" />
            <input className="input" placeholder="Order ID (if any)" />
            <textarea required rows={5} className="input sm:col-span-2" placeholder="How can we help? *" />
          </SimpleForm>
        </div>
      </div>
    </>
  );
}
