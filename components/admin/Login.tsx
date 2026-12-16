"use client";

import { useRef, useState, type FormEvent } from "react";
import { Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError, type StorageMode, type User } from "./client";

export type AdminSession = { user: User; publishing: boolean; storage: StorageMode; enquiries: boolean };

/** Username + password, then (for accounts with two-step sign-in) the authenticator code. */
export function Login({ onDone, note }: { onDone: (session: AdminSession) => void; note?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const creds = useRef({ username: "", password: "" });

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    if (!needCode) creds.current = { username: String(data.get("username") || ""), password: String(data.get("password") || "") };
    setBusy(true);
    setError("");
    try {
      await api<{ user: User }>("/login", { ...creds.current, code: needCode ? String(data.get("code") || "") : undefined });
      // Verify the new session cookie and load the server's actual publishing capability.
      const session = await api<AdminSession>("/me");
      creds.current = { username: "", password: "" };
      onDone(session);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not sign in.";
      if (err instanceof ApiError && err.needCode && !needCode) {
        // Password accepted; this account also needs its authenticator code.
        setNeedCode(true);
      } else {
        setError(message);
        if (err instanceof ApiError && err.status === 401 && !err.needCode) {
          // Wrong password (or it changed): start again from the username.
          setNeedCode(false);
          creds.current = { username: "", password: "" };
        }
      }
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5" noValidate={false}>
      <div className="grid justify-items-center gap-2 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/logo.png" alt="JIS Group" width={52} height={52} />
        <h1 className="font-heading text-xl font-bold">{needCode ? "Two-step sign-in" : "JIS Admin"}</h1>
        <p className="text-sm text-muted-foreground">
          {needCode ? "Enter the 6-digit code from your authenticator app." : note || "Sign in to manage the website."}
        </p>
      </div>

      {needCode ? (
        <div className="grid gap-2">
          <Label htmlFor="admin-code">Authentication code</Label>
          <Input
            id="admin-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            maxLength={7}
            required
            autoFocus
            placeholder="123 456"
            className="text-center text-lg tracking-[0.3em]"
          />
        </div>
      ) : (
        <>
          <div className="grid gap-2">
            <Label htmlFor="admin-username">Username</Label>
            <Input id="admin-username" name="username" required autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="admin-password">Password</Label>
            <Input id="admin-password" name="password" type="password" required autoComplete="current-password" />
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy} className="w-full">
        {busy ? <Loader2 className="animate-spin" /> : needCode ? <ShieldCheck /> : <LockKeyhole />}
        {needCode ? "Verify" : "Sign in"}
      </Button>
      {needCode && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => {
            setNeedCode(false);
            setError("");
            creds.current = { username: "", password: "" };
          }}
        >
          Use a different account
        </Button>
      )}
    </form>
  );
}
