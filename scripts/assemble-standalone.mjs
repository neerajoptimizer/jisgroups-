// Completes the server that `next build` writes to .next/standalone: Next.js leaves out the public
// files and the browser assets (.next/static), and the database is first filled from content/.
// The result is self-contained: start it with `node .next/standalone/server.js`.
// With --clean (before `next build`) it removes the previous output instead: Next.js does not clear it.
import { cpSync, existsSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const out = `${root}.next/standalone/`;
if (process.argv.includes("--clean")) {
  rmSync(out, { recursive: true, force: true });
  process.exit(0);
}
if (!existsSync(`${out}server.js`)) throw new Error(`No standalone server at ${out}; run next build first.`);

for (const [from, to] of [
  ["public", "public"],
  [".next/static", ".next/static"],
  ["content", "content"],
]) {
  rmSync(out + to, { recursive: true, force: true });
  cpSync(root + from, out + to, { recursive: true });
}
// Next.js also copies local .env files; the server gets its settings from its own environment
// (systemd's EnvironmentFile), so never ship a developer's local file.
for (const name of readdirSync(out)) if (name.startsWith(".env")) rmSync(out + name);
// Anything else at the top was traced by mistake (server code reading a path the build could not
// resolve) and would ship project files: mark such run-time paths with /*turbopackIgnore: true*/.
const expected = new Set(["server.js", "package.json", "node_modules", ".next", "public", "content"]);
const unexpected = readdirSync(out).filter((name) => !expected.has(name));
if (unexpected.length) throw new Error(`Unexpected files traced into ${out}: ${unexpected.join(", ")}.`);
console.log("Standalone server ready: .next/standalone/server.js");
