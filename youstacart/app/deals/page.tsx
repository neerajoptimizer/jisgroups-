import type { Metadata } from "next";
import { Zap } from "lucide-react";
import { products } from "@/lib/data";
import Countdown from "@/components/Countdown";
import ProductListing from "@/components/ProductListing";

export const metadata: Metadata = { title: "Today's Deals & Flash Sale", description: "Limited-time flash deals and offers on YouStaCart." };

export default function DealsPage() {
  const items = products.filter((p) => p.discount >= 40 || p.tags.includes("flash") || p.tags.includes("deal"));
  return (
    <>
      <div className="bg-gradient-to-r from-ink to-[#14636f] text-white">
        <div className="container-x flex flex-col items-start justify-between gap-5 py-10 md:flex-row md:items-center">
          <div>
            <p className="flex items-center gap-2 text-3xl font-extrabold md:text-4xl"><Zap className="fill-accent text-accent" size={34} /> Flash Sale</p>
            <p className="mt-1 text-white/75">{items.length} deals with up to 60% off — ends at midnight!</p>
          </div>
          <Countdown />
        </div>
      </div>
      <div className="container-x py-6"><ProductListing items={items} initialSort="discount" /></div>
    </>
  );
}
