"use client";

import Link from "next/link";
import { getProduct } from "@/lib/data";
import { useStore } from "@/lib/store";
import ProductCard from "@/components/ProductCard";
import { Breadcrumbs } from "@/components/ui";

export default function WishlistPage() {
  const { wishlist, ready } = useStore();
  const items = wishlist.map(getProduct).filter((p) => !!p);
  return (
    <div className="container-x pb-6">
      <Breadcrumbs items={[{ label: "Wishlist" }]} />
      <h1 className="mb-4 text-2xl font-bold text-ink">My Wishlist <span className="text-base font-normal text-slate-500">({items.length})</span></h1>
      {!ready ? null : items.length === 0 ? (
        <div className="card py-16 text-center">
          <p className="text-6xl">💚</p>
          <p className="mt-3 font-semibold text-ink">Your wishlist is empty</p>
          <p className="text-sm text-slate-500">Tap the heart on any product to save it here.</p>
          <Link href="/products" className="btn btn-primary mt-5">Explore Products</Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{items.map((p) => <ProductCard key={p!.id} p={p!} />)}</div>
      )}
    </div>
  );
}
