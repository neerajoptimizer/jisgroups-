import type { Metadata } from "next";
import { PageHero } from "@/components/ui";

export const metadata: Metadata = { title: "FAQ", description: "Frequently asked questions about shopping and selling on YouStaCart." };

const FAQ = [
  ["How do I place an order?", "Browse or search for a product, choose variants, click Add to Cart or Buy Now, then complete checkout with your address and payment method."],
  ["What payment methods are accepted?", "UPI, credit/debit cards (Visa, Mastercard, RuPay), net banking, wallets and Cash on Delivery on eligible orders."],
  ["Is delivery free?", "Yes — delivery is free on orders above ₹499. A small ₹49 fee applies to orders below that."],
  ["How long does delivery take?", "Most orders arrive in 2–5 business days. Remote pin codes may take up to 7 days."],
  ["What is the return policy?", "Most products can be returned or replaced within 7 days of delivery. Refunds are processed within 5–7 business days after pickup."],
  ["How do I track my order?", "Use the Track Order page with your order ID, or check My Account → My Orders."],
  ["Are the products genuine?", "Every seller is verified and products are sourced from brands or authorised distributors. Counterfeit listings are removed immediately."],
  ["How can I become a seller?", "Visit Become a Seller, fill in the registration form and our onboarding team will contact you within 24 hours."],
];

export default function FaqPage() {
  return (
    <>
      <PageHero title="Frequently Asked Questions" sub="Quick answers to the most common questions." />
      <div className="container-x max-w-3xl space-y-3 py-10">
        {FAQ.map(([q, a]) => (
          <details key={q} className="card group p-5">
            <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-ink">{q}<span className="text-xl text-brand transition group-open:rotate-45">+</span></summary>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">{a}</p>
          </details>
        ))}
      </div>
    </>
  );
}
