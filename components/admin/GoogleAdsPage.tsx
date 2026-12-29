"use client";

import { useCallback, useEffect, useState } from "react";
import { CircleAlert, MousePointerClick, RefreshCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AD_CLICK_KEYS } from "@/lib/ad-click";
import { ADS_FEED_PATH, CONVERSIONS, type AdsFeedOverview } from "@/lib/ads-feed";
import { Spinner } from "./AdminApp";
import { api, type ApiError } from "./client";
import { hashOf, useAdmin, type Route } from "./context";
import { EnquiryStatusBadge, enquiryDateTime } from "./enquiry-display";
import { PageHeader } from "./fields";

const PAGE_SIZE = 50;

export function GoogleAdsPage() {
  const { siteUrl, sessionExpired } = useAdmin();
  const [data, setData] = useState<AdsFeedOverview | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [shown, setShown] = useState(PAGE_SIZE);

  /** Reads the page's data; with `change`, saves the setting first. */
  const load = useCallback(
    (change?: { notQualified: boolean }) => {
      setBusy(true);
      setError("");
      api<AdsFeedOverview>("/google-ads", change)
        .then(setData)
        .catch((e: ApiError) => {
          if (e.status === 401) sessionExpired();
          setError(e.message);
        })
        .finally(() => setBusy(false));
    },
    [sessionExpired],
  );
  useEffect(() => load(), [load]);

  const fetched = data?.lastFetch;
  return (
    <>
      <PageHeader
        title="Google Ads"
        description="Leads that came from a Google ad, and the file Google Ads imports them from every day."
        actions={
          <Button variant="outline" size="sm" disabled={busy} onClick={() => load()}>
            <RefreshCw className={busy ? "animate-spin" : ""} /> <span className="max-sm:sr-only">Refresh</span>
          </Button>
        }
      />
      <div className="grid gap-4">
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>{error}</AlertTitle>
          </Alert>
        )}
        {!data && !error && <Spinner label="Loading Google Ads leads…" />}
        {data && (
          <>
            {!data.configured && (
              <Alert className="border-amber-200 bg-amber-50 text-amber-900">
                <CircleAlert />
                <AlertTitle>The feed is off: it has no username and password yet.</AlertTitle>
                <AlertDescription className="text-amber-900">
                  Add GOOGLE_ADS_FEED_USER and GOOGLE_ADS_FEED_PASSWORD (at least 24 characters) to the server configuration, then restart the API. Click IDs are saved with new leads meanwhile.
                </AlertDescription>
              </Alert>
            )}
            <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
              <Figure label="Leads with a click ID" value={data.leads.length} />
              <Figure label="Rows in the feed" value={data.leads.reduce((rows, lead) => rows + lead.conversions.length, 0)} />
              <Figure
                label="Last fetched (IST)"
                value={fetched ? enquiryDateTime(fetched.at) : "Never"}
                note={fetched ? `${fetched.rows} ${fetched.rows === 1 ? "row" : "rows"}, by ${fetched.agent}` : undefined}
              />
            </div>
            <Card>
              <CardHeader>
                <CardTitle>Feed for Google Ads Data Manager</CardTitle>
                <CardDescription>
                  A lead has a “{CONVERSIONS.qualified_at}” row for 60 days after it is first marked Qualified, Negotiation or Won, and a “{CONVERSIONS.converted_at}” row for 60 days after it is first marked Won. Leads with any other status are left out.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <p className="rounded-md bg-muted px-3 py-2 font-mono text-xs break-all select-all">{siteUrl + ADS_FEED_PATH}</p>
                <p className="text-muted-foreground">It opens with the feed&apos;s own username and password from the server configuration, not with an admin login.</p>
                <label className="flex items-start gap-2 border-t pt-4">
                  <Checkbox className="mt-0.5" checked={data.notQualified} disabled={busy} onCheckedChange={(on) => load({ notQualified: on === true })} />
                  <span>
                    <span className="font-medium">Also send Not Qualified leads</span>
                    <span className="mt-0.5 block text-muted-foreground">First create a conversion action named “{CONVERSIONS.not_qualified_at}” in Google Ads. Without it, Google reports an error for these rows.</span>
                  </span>
                </label>
              </CardContent>
            </Card>
            <Leads leads={data.leads.slice(0, shown)} />
            {data.leads.length > shown && (
              <Button variant="outline" size="sm" className="justify-self-center" onClick={() => setShown(shown + PAGE_SIZE)}>
                Show more ({data.leads.length - shown} left)
              </Button>
            )}
          </>
        )}
      </div>
    </>
  );
}

function Figure({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <p className={`font-semibold tabular-nums ${typeof value === "number" ? "text-2xl" : "py-1 text-base/6"}`}>{value}</p>
        {note && <CardDescription className="line-clamp-2 text-xs break-all">{note}</CardDescription>}
      </CardHeader>
    </Card>
  );
}

function Leads({ leads }: { leads: AdsFeedOverview["leads"] }) {
  const { navigate } = useAdmin();
  return (
    <Card className="overflow-hidden py-0">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-full">Lead</TableHead>
            <TableHead className="max-xl:hidden">Click ID</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="max-lg:hidden">Received (IST)</TableHead>
            <TableHead>In the feed</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {leads.map((lead) => {
            const to: Route = { page: "enquiries", id: lead.id };
            return (
              <TableRow key={lead.id}>
                <TableCell className="max-w-0 min-w-32 whitespace-normal">
                  <a
                    href={hashOf(to)}
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(to);
                    }}
                    className="block font-medium break-words text-primary hover:underline"
                  >
                    {lead.name}
                  </a>
                  {lead.company && <p className="text-xs break-words text-muted-foreground">{lead.company}</p>}
                </TableCell>
                <TableCell className="max-xl:hidden">
                  {AD_CLICK_KEYS.map((key) =>
                    lead[key] ? (
                      <p key={key} title={lead[key]} className="max-w-56 truncate font-mono text-xs">
                        <span className="text-muted-foreground">{key}</span> {lead[key]}
                      </p>
                    ) : null,
                  )}
                </TableCell>
                <TableCell>
                  <EnquiryStatusBadge value={lead.status} />
                </TableCell>
                <TableCell className="text-xs text-muted-foreground max-lg:hidden">{enquiryDateTime(lead.receivedAt)}</TableCell>
                <TableCell className="min-w-32 text-xs whitespace-normal md:min-w-52 xl:whitespace-nowrap">
                  {lead.conversions.map(({ name, at }) => (
                    <p key={name}>
                      {name} <span className="text-muted-foreground max-sm:hidden">· {enquiryDateTime(at)}</span>
                    </p>
                  ))}
                  {!lead.conversions.length && <span className="text-muted-foreground">No</span>}
                </TableCell>
              </TableRow>
            );
          })}
          {!leads.length && (
            <TableRow>
              <TableCell colSpan={5} className="py-12 text-center whitespace-normal">
                <MousePointerClick className="mx-auto mb-3 size-7 text-muted-foreground" />
                <p className="font-medium">No leads with a click ID yet</p>
                <p className="mt-1 text-muted-foreground">When someone opens the website from a Google ad and sends a form, the lead appears here. Auto-tagging must be on in Google Ads.</p>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </Card>
  );
}
