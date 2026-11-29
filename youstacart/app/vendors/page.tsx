import Link from "next/link";
import type { Metadata } from "next";
import { vendors } from "@/lib/data";
import VendorCard from "@/components/VendorCard";
import { PageHero } from "@/components/ui";

export const metadata: Metadata = { title: "All Vendors", description: "Shop from verified sellers on YouStaCart." };

export default function VendorsPage() {
  return (
    <>
      <PageHero title="All Vendors" sub="Discover trusted, verified sellers from across India — each with their own storefront." />
      <div className="container-x py-8">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{vendors.map((v) => <VendorCard key={v.slug} v={v} />)}</div>
        <div className="mt-10 flex flex-col items-center justify-between gap-4 rounded-2xl bg-brand p-8 text-white md:flex-row">
          <div><p className="text-2xl font-bold">Want to sell on YouStaCart?</p><p className="text-white/85">Reach crores of customers. Zero listing fee for the first 3 months.</p></div>
          <Link href="/sell" className="btn bg-white text-brand-600">Register as Seller →</Link>
        </div>
      </div>
    </>
  );
}
