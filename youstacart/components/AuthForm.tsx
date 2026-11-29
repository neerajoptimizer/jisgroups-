"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (mode === "register" && f.get("password") !== f.get("confirm")) return setErr("Passwords do not match");
    const name = String(f.get("name") || String(f.get("email")).split("@")[0]);
    try { localStorage.setItem("ysc_user", JSON.stringify({ name, email: f.get("email"), phone: f.get("phone") || "" })); } catch {}
    router.push("/account");
  };
  return (
    <div className="container-x grid place-items-center py-10">
      <div className="card grid w-full max-w-4xl overflow-hidden md:grid-cols-2">
        <div className="relative hidden flex-col justify-between bg-ink p-10 text-white md:flex">
          <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brand/30" />
          <div className="relative">
            <p className="text-3xl font-bold">{mode === "login" ? "Welcome back!" : "Join YouStaCart"}</p>
            <p className="mt-2 text-white/70">Track orders, save your wishlist and get personalised offers.</p>
          </div>
          <p className="relative text-[120px] leading-none">🛍️</p>
        </div>
        <form onSubmit={submit} className="space-y-3 p-6 md:p-10">
          <Image src="/logo.png" alt="YouStaCart" width={772} height={301} className="mb-2 h-10 w-auto" />
          <h1 className="text-xl font-bold text-ink">{mode === "login" ? "Sign in to your account" : "Create your account"}</h1>
          {mode === "register" && <input required name="name" className="input" placeholder="Full name" />}
          <input required name="email" type="email" className="input" placeholder="Email address" />
          {mode === "register" && <input name="phone" className="input" placeholder="Mobile number" inputMode="numeric" maxLength={10} />}
          <input required name="password" type="password" minLength={6} className="input" placeholder="Password" />
          {mode === "register" && <input required name="confirm" type="password" minLength={6} className="input" placeholder="Confirm password" />}
          {mode === "login" && (
            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#2faf40]" /> Remember me</label>
              <a href="#" className="text-brand-600">Forgot password?</a>
            </div>
          )}
          {err && <p className="text-sm text-red-500">{err}</p>}
          <button className="btn btn-primary w-full py-3">{mode === "login" ? "Sign In" : "Create Account"}</button>
          <p className="text-center text-sm text-slate-500">
            {mode === "login" ? <>New to YouStaCart? <Link href="/register" className="font-semibold text-brand-600">Create an account</Link></> : <>Already have an account? <Link href="/login" className="font-semibold text-brand-600">Sign in</Link></>}
          </p>
        </form>
      </div>
    </div>
  );
}
