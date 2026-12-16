// A tiny in-memory stand-in for the GitHub REST endpoints the admin dashboard uses, for smoke tests.
// Files are stored per commit as full snapshots; object ids are real git blob shas.
import { createHash } from "node:crypto";
import http from "node:http";

const blobSha = (buf) => createHash("sha1").update(`blob ${buf.length}\0`).update(buf).digest("hex");
const randomSha = () => createHash("sha1").update(String(Math.random())).digest("hex");

export async function startFakeGitHub({ token, repo, branch = "main", files = {} }) {
  const blobs = new Map();
  const trees = new Map();
  const commits = new Map();
  const put = (buf) => {
    const sha = blobSha(buf);
    blobs.set(sha, buf);
    return sha;
  };
  const rootTree = randomSha();
  trees.set(rootTree, new Map(Object.entries(files).map(([path, text]) => [path, put(Buffer.from(text))])));
  let head = randomSha();
  commits.set(head, { tree: rootTree, parents: [], message: "initial", date: new Date().toISOString() });
  const state = { failNextRefUpdate: false, requests: [] };

  const filesAt = (commit) => trees.get(commits.get(commit)?.tree);
  const isAncestor = (a, b) => {
    for (const stack = [b]; stack.length; ) {
      const c = stack.pop();
      if (c === a) return true;
      stack.push(...(commits.get(c)?.parents || []));
    }
    return false;
  };

  const server = http.createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : undefined;
    const url = new URL(req.url, "http://x");
    state.requests.push(`${req.method} ${url.pathname}`);
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { message: "Bad credentials" });
    const prefix = `/repos/${repo}`;
    if (!url.pathname.startsWith(prefix)) return send(404, { message: "Not Found" });
    const p = decodeURIComponent(url.pathname.slice(prefix.length));
    let m;

    if (req.method === "GET" && (m = /^\/contents\/(.+)$/.exec(p))) {
      const ref = url.searchParams.get("ref");
      const snapshot = filesAt(ref === branch ? head : ref);
      if (!snapshot) return send(404, { message: "No commit found for the ref" });
      const path = m[1];
      if (snapshot.has(path)) {
        const sha = snapshot.get(path);
        return send(200, { type: "file", path, sha, encoding: "base64", content: blobs.get(sha).toString("base64") });
      }
      const dir = [...snapshot].filter(([f]) => f.startsWith(`${path}/`) && !f.slice(path.length + 1).includes("/"));
      if (!dir.length) return send(404, { message: "Not Found" });
      return send(200, dir.map(([f, sha]) => ({ type: "file", name: f.slice(path.length + 1), path: f, sha })));
    }
    if (req.method === "GET" && (m = /^\/git\/blobs\/([0-9a-f]{40})$/.exec(p))) {
      const buf = blobs.get(m[1]);
      return buf ? send(200, { sha: m[1], encoding: "base64", content: buf.toString("base64") }) : send(404, { message: "Not Found" });
    }
    if (req.method === "POST" && p === "/git/blobs") return send(201, { sha: put(Buffer.from(body.content, body.encoding === "base64" ? "base64" : "utf8")) });
    if (req.method === "GET" && p === `/git/ref/heads/${branch}`) return send(200, { object: { sha: head } });
    if (req.method === "GET" && (m = /^\/git\/commits\/([0-9a-f]{40})$/.exec(p)))
      return commits.has(m[1]) ? send(200, { sha: m[1], tree: { sha: commits.get(m[1]).tree } }) : send(404, { message: "Not Found" });
    if (req.method === "POST" && p === "/git/trees") {
      const next = new Map(trees.get(body.base_tree));
      for (const e of body.tree) {
        if (e.sha === null) next.delete(e.path);
        else next.set(e.path, e.sha ?? put(Buffer.from(e.content)));
      }
      const sha = randomSha();
      trees.set(sha, next);
      return send(201, { sha });
    }
    if (req.method === "POST" && p === "/git/commits") {
      const sha = randomSha();
      commits.set(sha, { tree: body.tree, parents: body.parents, message: body.message, date: new Date().toISOString() });
      return send(201, { sha });
    }
    if (req.method === "PATCH" && p === `/git/refs/heads/${branch}`) {
      if (state.failNextRefUpdate) {
        // Simulate another writer's commit landing first.
        state.failNextRefUpdate = false;
        const other = randomSha();
        commits.set(other, { tree: commits.get(head).tree, parents: [head], message: "concurrent", date: new Date().toISOString() });
        head = other;
      }
      if (!isAncestor(head, body.sha)) return send(422, { message: "Update is not a fast forward" });
      head = body.sha;
      return send(200, { object: { sha: head } });
    }
    if (req.method === "GET" && p === "/commits") {
      // Newest first along first parents; with ?path=, only commits that changed files under it.
      const path = url.searchParams.get("path") || "";
      const perPage = Number(url.searchParams.get("per_page") || 30);
      const out = [];
      for (let c = head; c && out.length < perPage; c = commits.get(c).parents[0]) {
        const { parents, message, date } = commits.get(c);
        const now = filesAt(c);
        const before = parents[0] ? filesAt(parents[0]) : new Map();
        const changed = [...new Set([...now.keys(), ...before.keys()])].some((f) => (!path || f === path || f.startsWith(`${path}/`)) && now.get(f) !== before.get(f));
        if (changed) out.push({ sha: c, html_url: `https://github.com/${repo}/commit/${c}`, commit: { message, author: { name: "site-bot", date } } });
      }
      return send(200, out);
    }
    if (req.method === "GET" && (m = /^\/compare\/([0-9a-f]{40})\.\.\.([0-9a-f]{40})$/.exec(p))) {
      const [, base, target] = m;
      const status = base === target ? "identical" : isAncestor(base, target) ? "ahead" : isAncestor(target, base) ? "behind" : "diverged";
      return send(200, { status });
    }
    send(404, { message: "Not Found" });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    state,
    head: () => head,
    file: (path) => {
      const sha = filesAt(head).get(path);
      return sha ? { sha, buf: blobs.get(sha) } : null;
    },
    message: () => commits.get(head).message,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
