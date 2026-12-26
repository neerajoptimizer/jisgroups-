"use client";

import { useEffect, useState } from "react";
import { Bell, BellRing, Loader2, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "./client";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const currentSubscription = async () => (await navigator.serviceWorker.getRegistration("/admin"))?.pushManager.getSubscription() ?? null;

/** Stops alerts on this device. Also used when signing out: leads must not show on a signed-out phone. */
export async function stopLeadAlerts() {
  if (!supported()) return;
  const subscription = await currentSubscription();
  if (!subscription) return;
  await subscription.unsubscribe();
  await api("/push", { remove: subscription.endpoint });
}

export function LeadAlerts() {
  const [state, setState] = useState<"loading" | "unsupported" | "off" | "on">("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      if (!supported()) return "unsupported" as const;
      const subscription = Notification.permission === "granted" ? await currentSubscription() : null;
      if (!subscription) return "off" as const;
      await api("/push", { subscription }); // the server may have dropped this device
      return "on" as const;
    })().catch(() => "off" as const).then((next) => { if (active) setState(next); });
    return () => { active = false; };
  }, []);

  async function turnOn() {
    setState("loading"); setError("");
    try {
      if (await Notification.requestPermission() !== "granted") throw new Error("Notifications are blocked. Allow them for this site in your browser or phone settings, then try again.");
      const registration = await navigator.serviceWorker.register("/admin-sw.js", { scope: "/admin" });
      await activated(registration);
      const { publicKey } = await api<{ publicKey: string }>("/push");
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
      await api("/push", { subscription });
      setState("on");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not turn on lead alerts.");
      setState("off");
    }
  }
  async function turnOff() {
    setState("loading"); setError("");
    try { await stopLeadAlerts(); setState("off"); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not turn off lead alerts."); setState("off"); }
  }

  return <section aria-label="Lead alerts" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 max-sm:border-0 max-sm:bg-transparent max-sm:p-0">
    <div className={`flex min-w-0 items-center gap-3 ${error || state === "unsupported" ? "" : "max-sm:hidden"}`}>
      {state === "on" ? <BellRing className="size-5 shrink-0 text-green-700" /> : <Bell className="size-5 shrink-0 text-muted-foreground" />}
      <div className="min-w-0">
        <p className="text-sm font-medium">{state === "on" ? "Lead alerts are on for this device" : "Get an alert for every new lead"}</p>
        <p className={`text-xs ${error ? "text-destructive" : "text-muted-foreground"}`} role={error ? "alert" : undefined}>{error || (state === "unsupported" ? "This browser cannot show alerts. Use Chrome, or the Android app." : "Alerts arrive even when the dashboard is closed. Signing out turns them off.")}</p>
      </div>
    </div>
    <div className="flex flex-wrap gap-2">
      {state !== "unsupported" && <Button size="sm" variant={state === "on" ? "outline" : "default"} disabled={state === "loading"} onClick={state === "on" ? turnOff : turnOn}>{state === "loading" && <Loader2 className="animate-spin" />} {state === "on" ? "Turn off alerts" : "Turn on alerts"}</Button>}
      <Button size="sm" variant="outline" asChild><a href="/jis-admin.apk" download><Smartphone /> Android app</a></Button>
    </div>
  </section>;
}

/** Subscribing needs an active service worker; a first registration is still installing. */
function activated(registration: ServiceWorkerRegistration) {
  const worker = registration.installing ?? registration.waiting;
  if (registration.active || !worker) return;
  return new Promise<void>((resolve) => worker.addEventListener("statechange", () => { if (worker.state === "activated") resolve(); }));
}
