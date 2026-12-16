"use client";

import { useCallback, useEffect, useState } from "react";
import { CircleAlert, CircleCheck, Clock3, ExternalLink, RefreshCw } from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, ApiError, displayName, liveCommit, timeAgo, type Activity, type StorageMode } from "./client";
import { useAdmin } from "./context";
import { PageHeader } from "./fields";
import { Spinner } from "./AdminApp";

/** Splits "settings: update Contact (alice via admin)" into what changed and who changed it. */
export function describe(a: Activity) {
  const m = /^(.*?)\s*\(([a-z0-9._-]+) via admin\)$/.exec(a.message);
  const what = (m ? m[1] : a.message).replace(/^(blog|settings):\s*/, (_, kind: string) => (kind === "blog" ? "Blog: " : "Settings: "));
  return { what: what.charAt(0).toUpperCase() + what.slice(1), who: m ? displayName(m[2]) : a.url ? `${a.author || "Developer"} (code change)` : displayName(a.author || "Local user") };
}

export type LiveState = { live: string | null; upToDate: boolean | null; local?: boolean };

/** Is the newest content change already on the website? */
export async function websiteStatus(latest?: Activity, storage?: StorageMode): Promise<LiveState> {
  if (storage === "local") return { live: null, upToDate: null, local: true };
  const live = await liveCommit();
  if (!live || !latest) return { live, upToDate: null };
  try {
    return { live, upToDate: (await api<{ live: boolean }>(`/deployed?commit=${latest.sha}&live=${live}`)).live };
  } catch {
    return { live, upToDate: null };
  }
}

export function LiveStatus({ state }: { state: LiveState | null }) {
  if (!state) return <p className="text-sm text-muted-foreground">Checking…</p>;
  if (state.local) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><CircleCheck className="size-4" /> Local workspace. Refresh the local site to review saved changes.</p>;
  if (state.upToDate === null)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Clock3 className="size-4" /> {state.live ? `Live version ${state.live.slice(0, 7)}` : "The live version could not be read."}
      </p>
    );
  return state.upToDate ? (
    <p className="flex items-center gap-2 text-sm font-medium text-green-700">
      <CircleCheck className="size-4" /> Up to date — all saved changes are live.
    </p>
  ) : (
    <p className="flex items-center gap-2 text-sm font-medium text-amber-700">
      <Clock3 className="size-4" /> Updating — the latest changes go live in a few minutes.
    </p>
  );
}

export function ActivityPage() {
  const { sessionExpired, storage } = useAdmin();
  const [list, setList] = useState<Activity[] | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<LiveState | null>(null);

  const load = useCallback(() => {
    setError("");
    setStatus(null);
    api<{ activity: Activity[] }>("/activity")
      .then((r) => {
        setList(r.activity);
        websiteStatus(r.activity[0], storage).then(setStatus);
      })
      .catch((e: ApiError) => {
        if (e.status === 401) sessionExpired();
        setError(e.message);
      });
  }, [sessionExpired, storage]);
  useEffect(load, [load]);

  return (
    <>
      <PageHeader
        title="Activity log"
        description={storage === "local" ? "Changes saved in this local workspace. These edits do not publish to the production website." : "Every change to posts and settings is a saved version on GitHub, so it can always be traced and undone."}
        actions={
          <Button variant="outline" size="sm" onClick={load}>
            <RefreshCw /> Refresh
          </Button>
        }
      />
      <div className="grid gap-4">
        <Card size="sm">
          <CardContent>
            <LiveStatus state={status} />
          </CardContent>
        </Card>
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>{error}</AlertTitle>
          </Alert>
        )}
        {!list && !error && <Spinner label="Loading activity…" />}
        {list && (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-full">Change</TableHead>
                  <TableHead className="max-md:hidden">By</TableHead>
                  <TableHead>When</TableHead>
                  <TableHead className="text-right">{storage === "local" ? "Local save" : "Version"}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.map((a) => {
                  const d = describe(a);
                  return (
                    <TableRow key={a.sha}>
                      <TableCell className="max-w-0 min-w-56 whitespace-normal">
                        <span className="line-clamp-2">{d.what}</span>
                        <span className="text-xs text-muted-foreground md:hidden">{d.who}</span>
                      </TableCell>
                      <TableCell className="text-muted-foreground max-md:hidden">{d.who}</TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground" title={a.date ? new Date(a.date).toLocaleString("en-IN") : ""}>
                        {timeAgo(a.date)}
                      </TableCell>
                      <TableCell className="text-right">
                        {a.url ? (
                          <a href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline">
                            {a.sha.slice(0, 7)} <ExternalLink className="size-3" />
                          </a>
                        ) : (
                          <span className="font-mono text-xs" title="Saved locally">{a.sha.slice(0, 7)}</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {!list.length && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                      No changes yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>
    </>
  );
}
