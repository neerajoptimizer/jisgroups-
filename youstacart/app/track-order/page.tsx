import { PageHero } from "@/components/ui";
import TrackForm from "./TrackForm";

export const metadata = { title: "Track Order" };

export default async function TrackPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id = "" } = await searchParams;
  return (
    <>
      <PageHero title="Track Your Order" sub="Enter your order ID and mobile number to see live status." />
      <div className="container-x py-8"><TrackForm initial={id} /></div>
    </>
  );
}
