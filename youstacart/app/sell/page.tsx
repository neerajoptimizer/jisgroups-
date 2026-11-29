import type { Metadata } from "next";
import { categories } from "@/lib/data";
import SimpleForm from "@/components/SimpleForm";

export const metadata: Metadata = { title: "Become a Seller", description: "Sell on YouStaCart and reach customers across India." };

export default function SellPage() {
  return (
    <>
      <section className="relative overflow-hidden bg-ink text-white">
        <div className="absolute -right-20 -top-20 h-80 w-80 rounded-full bg-brand/25" />
        <div className="container-x relative grid items-center gap-8 py-12 md:grid-cols-2 md:py-16">
          <div>
            <p className="mb-2 inline-block rounded-full bg-brand px-3 py-1 text-xs font-bold">0% commission for 3 months</p>
            <h1 className="text-3xl font-bold md:text-5xl">Sell on YouStaCart.<br /><span className="text-brand">Grow your business.</span></h1>
            <p className="mt-4 max-w-md text-white/75">Join 10,000+ sellers reaching crores of customers. Your own storefront, seller dashboard, fast payouts and pan-India shipping.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[["10K+", "Active sellers"], ["19K+", "Pin codes served"], ["7 days", "Payment cycle"], ["24×7", "Seller support"]].map(([a, b]) => (
              <div key={b} className="rounded-2xl bg-white/10 p-5"><p className="text-3xl font-bold text-brand">{a}</p><p className="text-sm text-white/70">{b}</p></div>
            ))}
          </div>
        </div>
      </section>
      <section className="container-x py-10">
        <h2 className="mb-6 text-center text-2xl font-bold text-ink">How it works</h2>
        <div className="grid gap-4 md:grid-cols-4">
          {[["📝", "Register", "Sign up with GST & bank details"], ["📦", "List Products", "Upload catalogue in minutes"], ["🚚", "Receive Orders", "We handle pickup & delivery"], ["💰", "Get Paid", "Payments every 7 days"]].map(([e, t, d], i) => (
            <div key={t} className="card p-5 text-center"><p className="text-4xl">{e}</p><p className="mt-2 text-xs font-bold text-brand-600">STEP {i + 1}</p><p className="font-bold text-ink">{t}</p><p className="text-sm text-slate-500">{d}</p></div>
          ))}
        </div>
      </section>
      <section className="container-x pb-6">
        <div className="card mx-auto max-w-3xl p-6 md:p-8">
          <h2 className="mb-1 text-xl font-bold text-ink">Seller Registration</h2>
          <p className="mb-5 text-sm text-slate-500">Fill in your details and our onboarding team will contact you within 24 hours.</p>
          <SimpleForm button="Submit Application" success="Application received! Our seller team will call you within 24 hours.">
            <input required className="input" placeholder="Your full name *" />
            <input required className="input" placeholder="Shop / business name *" />
            <input required type="email" className="input" placeholder="Email *" />
            <input required className="input" placeholder="Mobile number *" inputMode="numeric" />
            <input className="input" placeholder="GSTIN (optional)" />
            <input required className="input" placeholder="City *" />
            <select required defaultValue="" className="input sm:col-span-2"><option value="" disabled>Primary category *</option>{categories.map((c) => <option key={c.slug}>{c.name}</option>)}</select>
            <textarea className="input sm:col-span-2" rows={3} placeholder="Tell us about your products" />
          </SimpleForm>
        </div>
      </section>
    </>
  );
}
