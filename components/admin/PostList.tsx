"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CircleAlert, CircleCheck, ExternalLink, FilePlus2, Loader2, Pencil, RefreshCw, Search, Trash2 } from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, ApiError, formatDate, imageSrc, type ListedPost } from "./client";
import { hashOf, useAdmin } from "./context";
import { PageHeader } from "./fields";
import { Spinner } from "./AdminApp";

export function StatusBadge({ draft }: { draft: boolean }) {
  const { storage } = useAdmin();
  return draft ? (
    <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800">
      Draft
    </Badge>
  ) : (
    <Badge variant="outline" className="border-green-200 bg-green-50 text-green-800">
      {storage === "local" ? "Published locally" : "Published"}
    </Badge>
  );
}

export function PostList({ publishing }: { publishing: boolean }) {
  const { navigate, sessionExpired, trackDeploy, storage, refreshLocalContent } = useAdmin();
  const local = storage === "local";
  const [posts, setPosts] = useState<ListedPost[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "published" | "drafts">("all");
  const [confirmDelete, setConfirmDelete] = useState<ListedPost | null>(null);
  const [deleting, setDeleting] = useState("");

  const load = useCallback(() => {
    setError("");
    api<{ posts: ListedPost[] }>("/posts")
      .then((r) => setPosts(r.posts))
      .catch((e: ApiError) => {
        if (e.status === 401) sessionExpired();
        setError(e.message);
      });
  }, [sessionExpired]);

  useEffect(() => {
    if (publishing) load();
  }, [publishing, load]);

  async function remove(p: ListedPost) {
    setDeleting(p.slug);
    setNotice("");
    setError("");
    try {
      const r = await api<{ commit?: string }>("/delete", { slug: p.slug, baseSha: p.sha });
      setPosts((list) => list?.filter((x) => x.slug !== p.slug) ?? null);
      setNotice(local ? `Deleted "${p.title}" from the local workspace. Production is unchanged.` : p.draft ? `Deleted "${p.title}".` : `Deleted "${p.title}". The website updates in a few minutes.`);
      if (!p.draft && r.commit) trackDeploy(r.commit, `Deleted “${p.title}”`);
      refreshLocalContent();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) sessionExpired();
      setError(e instanceof Error ? e.message : "Could not delete.");
    } finally {
      setDeleting("");
    }
  }

  const drafts = posts?.filter((p) => p.draft).length ?? 0;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (posts || []).filter(
      (p) => (filter === "all" || (filter === "drafts") === p.draft) && (!q || `${p.title} ${p.description} ${p.tags.join(" ")} ${p.author}`.toLowerCase().includes(q)),
    );
  }, [posts, query, filter]);

  return (
    <>
      <PageHeader
        title="Blog posts"
        description={posts ? `${posts.length - drafts} ${local ? "published locally" : "published"} · ${drafts} ${drafts === 1 ? "draft" : "drafts"}` : local ? "Articles in this local workspace." : "Articles on the website's blog."}
        actions={
          <Button size="sm" onClick={() => navigate({ page: "post" })} disabled={!publishing}>
            <FilePlus2 /> New post
          </Button>
        }
      />

      <div className="grid gap-4">
        {notice && (
          <Alert className="border-green-200 bg-green-50 text-green-900">
            <CircleCheck />
            <AlertTitle>{notice}</AlertTitle>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle className="flex flex-wrap items-center gap-3">
              {error}
              <Button variant="outline" size="xs" onClick={load}>
                <RefreshCw /> Try again
              </Button>
            </AlertTitle>
          </Alert>
        )}

        {posts && posts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search posts…" className="pl-8" aria-label="Search posts" />
            </div>
            <div className="flex gap-1" role="group" aria-label="Filter posts">
              {(["all", "published", "drafts"] as const).map((f) => (
                <Button key={f} size="sm" variant={filter === f ? "secondary" : "ghost"} onClick={() => setFilter(f)} aria-pressed={filter === f} className="capitalize">
                  {f}
                </Button>
              ))}
            </div>
          </div>
        )}

        {publishing && !posts && !error && <Spinner label="Loading posts…" />}

        {posts && posts.length === 0 && (
          <Card className="items-center py-16 text-center">
            <p className="font-semibold">No posts yet</p>
            <p className="text-sm text-muted-foreground">Write the first article for the JIS blog.</p>
            <Button size="sm" onClick={() => navigate({ page: "post" })}>
              <FilePlus2 /> New post
            </Button>
          </Card>
        )}

        {posts && posts.length > 0 && (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-24 max-sm:hidden">
                    <span className="sr-only">Cover</span>
                  </TableHead>
                  <TableHead className="w-full">Post</TableHead>
                  <TableHead className="max-md:hidden">Status</TableHead>
                  <TableHead className="max-lg:hidden">Date</TableHead>
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((p) => (
                  <TableRow key={p.slug}>
                    <TableCell className="max-sm:hidden">
                      {p.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={imageSrc(p.image)} alt="" loading="lazy" className="aspect-[16/10] w-20 max-w-none rounded-md bg-muted object-cover" />
                      ) : (
                        <div className="aspect-[16/10] w-20 rounded-md bg-muted" />
                      )}
                    </TableCell>
                    <TableCell className="max-w-0 min-w-48 whitespace-normal">
                      <a
                        href={hashOf({ page: "post", slug: p.slug })}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate({ page: "post", slug: p.slug });
                        }}
                        className="line-clamp-2 font-medium hover:text-primary"
                      >
                        {p.title || p.slug}
                      </a>
                      <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                        <span className="md:hidden">{p.draft ? "Draft · " : ""}</span>
                        {p.author ? `${p.author} · ` : ""}
                        {p.tags.slice(0, 3).join(", ") || "No tags"}
                      </p>
                    </TableCell>
                    <TableCell className="max-md:hidden">
                      <StatusBadge draft={p.draft} />
                    </TableCell>
                    <TableCell className="text-muted-foreground max-lg:hidden">{formatDate(p.date)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon-sm" onClick={() => navigate({ page: "post", slug: p.slug })} aria-label={`Edit ${p.title}`} title="Edit">
                          <Pencil />
                        </Button>
                        {!p.draft && (
                          <Button variant="ghost" size="icon-sm" asChild title="View on website">
                            <a href={`/blog/${p.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`View ${p.title}`}>
                              <ExternalLink />
                            </a>
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setConfirmDelete(p)}
                          disabled={deleting === p.slug}
                          aria-label={`Delete ${p.title}`}
                          title="Delete"
                          className="text-muted-foreground hover:text-destructive"
                        >
                          {deleting === p.slug ? <Loader2 className="animate-spin" /> : <Trash2 />}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {!shown.length && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                      No posts match.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>

      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{confirmDelete?.title || confirmDelete?.slug}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {local ? "This post will be removed from the local workspace. Production is unchanged. The change is recorded in the local activity log." : <>{confirmDelete?.draft ? "This draft will be deleted permanently." : "The post will be removed from the website, and its address will stop working."} The change is kept in the activity log on GitHub.</>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const p = confirmDelete;
                setConfirmDelete(null);
                if (p) remove(p);
              }}
            >
              <Trash2 /> Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
