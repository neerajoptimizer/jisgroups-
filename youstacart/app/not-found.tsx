import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container-x py-20 text-center">
      <p className="text-8xl">🛒</p>
      <h1 className="mt-4 text-3xl font-bold text-ink">Page not found</h1>
      <p className="mt-2 text-slate-500">The page you&apos;re looking for doesn&apos;t exist or has moved.</p>
      <div className="mt-6 flex justify-center gap-3"><Link href="/" className="btn btn-primary">Go Home</Link><Link href="/categories" className="btn btn-outline">Browse Categories</Link></div>
    </div>
  );
}
