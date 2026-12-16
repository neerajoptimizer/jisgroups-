// Works around a Next.js static-export bug on Windows (seen in 16.4.6, still in 16.5.2).
//
// For each page, `next build` writes the App Router's prefetch segments as flat files named by
// convertSegmentPathToStaticExportFilename(): "/blog/__PAGE__" -> "out/blog/__next.blog.__PAGE__.txt",
// which is the URL the client router prefetches. The export collects segment paths with
// path.relative(), so on Windows they hold backslashes ("blog\__PAGE__"); only "/" is turned into
// ".", and the file lands at "out/blog/__next.blog/__PAGE__.txt" instead, so every link prefetch
// for a nested route gets a 404. Builds on Linux (CI and the server) are unaffected.
//
// This moves each file under an "__next.*" directory to the flat name the client requests, and
// removes the emptied directories. Segment names never contain "." or "/" (they are
// [A-Za-z0-9_@-] or "!"+base64url), so joining the path parts with "." gives the intended name.
// With nothing to fix (any non-Windows build), it changes nothing.
import { readdir, readFile, rename, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const outDir = fileURLToPath(new URL("../out/", import.meta.url));
if (!existsSync(outDir)) throw new Error(`No static export at ${outDir}; run next build first.`);

async function filesUnder(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await filesUnder(path)));
    else files.push(path);
  }
  return files;
}

let moved = 0;
async function flatten(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(dir, entry.name);
    if (!entry.name.startsWith("__next.")) {
      await flatten(path);
      continue;
    }
    for (const file of await filesUnder(path)) {
      const target = join(dir, [entry.name, ...relative(path, file).split(sep)].join("."));
      if (existsSync(target)) {
        if (!(await readFile(target)).equals(await readFile(file))) {
          throw new Error(`Both ${file} and ${target} exist with different contents.`);
        }
        await rm(file);
      } else {
        await rename(file, target);
      }
      moved++;
    }
    await rm(path, { recursive: true });
  }
}

await flatten(outDir);
if (moved) console.log(`Moved ${moved} prefetch segment files to their flat __next.*.txt names.`);
