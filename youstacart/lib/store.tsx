"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getProduct, type Product } from "./data";

export type CartLine = { slug: string; qty: number; color?: string; size?: string };
type Toast = { id: number; text: string };

type Store = {
  cart: CartLine[];
  wishlist: string[];
  compare: string[];
  ready: boolean;
  add: (p: Product, qty?: number, opts?: { color?: string; size?: string }) => void;
  setQty: (i: number, qty: number) => void;
  remove: (i: number) => void;
  clear: () => void;
  toggleWish: (slug: string) => void;
  toggleCompare: (slug: string) => void;
  cartCount: number;
  subtotal: number;
  mrpTotal: number;
  toasts: Toast[];
  notify: (text: string) => void;
};

const Ctx = createContext<Store | null>(null);

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {}
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartLine[]>([]);
  const [wishlist, setWish] = useState<string[]>([]);
  const [compare, setCompare] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    setCart(load("ysc_cart", []));
    setWish(load("ysc_wish", []));
    setCompare(load("ysc_compare", []));
    setReady(true);
  }, []);
  useEffect(() => { if (ready) save("ysc_cart", cart); }, [cart, ready]);
  useEffect(() => { if (ready) save("ysc_wish", wishlist); }, [wishlist, ready]);
  useEffect(() => { if (ready) save("ysc_compare", compare); }, [compare, ready]);

  const notify = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
  }, []);

  const add: Store["add"] = (p, qty = 1, opts = {}) => {
    setCart((c) => {
      const i = c.findIndex((l) => l.slug === p.slug && l.color === opts.color && l.size === opts.size);
      if (i >= 0) {
        const n = [...c];
        n[i] = { ...n[i], qty: Math.min(10, n[i].qty + qty) };
        return n;
      }
      return [...c, { slug: p.slug, qty, ...opts }];
    });
    notify(`Added to cart: ${p.name}`);
  };

  const value = useMemo<Store>(() => {
    let subtotal = 0, mrpTotal = 0, cartCount = 0;
    for (const l of cart) {
      const p = getProduct(l.slug);
      if (!p) continue;
      subtotal += p.price * l.qty;
      mrpTotal += p.mrp * l.qty;
      cartCount += l.qty;
    }
    return {
      cart, wishlist, compare, ready, add, notify, toasts, subtotal, mrpTotal, cartCount,
      setQty: (i, qty) => setCart((c) => c.map((l, j) => (j === i ? { ...l, qty: Math.max(1, Math.min(10, qty)) } : l))),
      remove: (i) => setCart((c) => c.filter((_, j) => j !== i)),
      clear: () => setCart([]),
      toggleWish: (slug) =>
        setWish((w) => {
          const has = w.includes(slug);
          notify(has ? "Removed from wishlist" : "Saved to wishlist ♥");
          return has ? w.filter((x) => x !== slug) : [...w, slug];
        }),
      toggleCompare: (slug) =>
        setCompare((w) => {
          if (w.includes(slug)) return w.filter((x) => x !== slug);
          notify("Added to compare");
          return [...w, slug].slice(-4);
        }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, wishlist, compare, ready, toasts, notify]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="fixed bottom-20 left-1/2 z-[100] flex -translate-x-1/2 flex-col items-center gap-2 md:bottom-6">
        {toasts.map((t) => (
          <div key={t.id} className="fade-up max-w-[90vw] rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-white shadow-lg">
            ✓ {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useStore() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useStore outside provider");
  return c;
}
