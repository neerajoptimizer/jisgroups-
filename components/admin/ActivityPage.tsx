"use client";

import { useCallback, useEffect, useState } from "react";
import { CircleAlert, CircleCheck, RefreshCw } from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, ApiError, displayName, timeAgo, type Activity, type StorageMode } from "./client";
import { useAdmin } from "./context";
import { PageHeader } from "./fields";
import { Spinner } from "./AdminApp";

/** Splits "settings: update Contact (alice via admin)" into what changed and who changed it. */
export function describe(a: Activity) {
  const m = /^(.*?)\s*\(([a-z0-9._-]+) via admin\)$/.exec(a.message);
  const what = (m ? m[1] : a.message).replace(/^(blog|settings):\s*/, (_, kind: string) => (kind === "blog" ? "Blog: " : "Settings: "));
  return { what: what.charAt(0).toUpperCase() + what.slice(1), who: displayName(m ? m[2] : a.author || "System") };
}

/** Saves go straight to the content database the website renders from. */
export function LiveStatus({ storage }: { storage: StorageMode }) {
  return storage === "local" ? (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <CircleCheck className="size-4" /> Local workspace: saves show on this local site at once. The production website is unchanged.
    </p>
  ) : (
    <p className="flex items-center gap-2 text-sm font-medium text-green-700">
      <CircleCheck className="size-4" /> Up to date: every save is live on the website as soon as it is saved.
    </p>
  );
}

export function ActivityPage() {
  const { sessionExpired, storage } = useAdmin();
  const [list, setList] = useState<Activity[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setError("");
    api<{ activity: Activity[] }>("/activity")
      .then((r) => setList(r.activity))
      .catch((e: ApiError) => {
        if (e.status === 401) sessionExpired();
        setError(e.message);
      });
  }, [sessionExpired]);
  useEffect(load, [load]);

  return (
    <>
      <PageHeader
        title="Activity log"
        description={storage === "local" ? "Changes saved in this local workspace. These edits do not publish to the production website." : "Every change to posts and settings, who made it and when. Each save also keeps the previous version in the content database."}
        actions={
          <Button variant="outline" size="sm" onClick={load}>
            <RefreshCw /> Refresh
          </Button>
        }
      />
      <div className="grid gap-4">
        <Card size="sm">
          <CardContent>
            <LiveStatus storage={storage} />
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
                    </TableRow>
                  );
                })}
                {!list.length && (
                  <TableRow>
                    <TableCell colSpan={3} className="py-10 text-center text-muted-foreground">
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
