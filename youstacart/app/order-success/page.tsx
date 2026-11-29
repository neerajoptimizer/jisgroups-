import Link from "next/link";
import { CheckCircle2 } from "lucide-react";

export const metadata = { title: "Order Placed" };

export default async function OrderSuccess({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  return (
    <div className="container-x py-16">
      <div className="card mx-auto max-w-lg p-8 text-center">
        <CheckCircle2 size={72} className="mx-auto text-brand" />
        <h1 className="mt-4 text-2xl font-bold text-ink">Order placed successfully!</h1>
        <p className="mt-2 text-slate-500">Thank you for shopping with YouStaCart. A confirmation has been sent to your phone.</p>
        {id && <p className="mt-4 rounded-lg bg-brand-50 py-2 font-mono font-semibold text-ink">Order ID: {id}</p>}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link href={`/track-order${id ? `?id=${id}` : ""}`} className="btn btn-dark">Track Order</Link>
          <Link href="/" className="btn btn-primary">Continue Shopping</Link>
        </div>
      </div>
    </div>
  );
}
