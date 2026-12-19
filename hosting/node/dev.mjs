// Local website + the same API used in production. No accounts or authentication bypasses.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../../", import.meta.url));
const children = new Set();
let stopping = false;

function start(args, env, stdout = "inherit") {
  const child = spawn(process.execPath, args, {
    cwd: root,
    env,
    stdio: ["inherit", stdout, "inherit"],
    windowsHide: true,
    // Unix process groups and Windows taskkill /T also stop Next's worker processes.
    detached: process.platform !== "win32",
  });
  children.add(child);
  child.once("exit", () => children.delete(child));
  return child;
}

function stopChild(child) {
  if (!child.pid || child.exitCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      resolve();
    };
    const deadline = setTimeout(() => {
      if (process.platform !== "win32") {
        try { process.kill(-child.pid, "SIGKILL"); } catch { /* Already stopped. */ }
      }
      done();
    }, 5000);
    child.once("exit", done);
    if (process.platform === "win32") {
      const killer = spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" });
      killer.once("error", () => { child.kill(); });
      killer.once("exit", () => { if (child.exitCode !== null) done(); });
    } else {
      try { process.kill(-child.pid, "SIGTERM"); } catch { done(); }
    }
  });
}

async function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  await Promise.all([...children].map(stopChild));
}

for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => void stop(0));

function completed(child) {
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => code === 0 ? resolve() : reject(new Error(`API compilation failed (${signal || code}).`)));
  });
}

function apiPort(child) {
  return new Promise((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => reject(new Error("The local API did not become ready within 15 seconds.")), 15_000);
    const failed = (error) => { clearTimeout(timer); reject(error); };
    child.once("error", failed);
    child.once("exit", (code) => failed(new Error(`The local API stopped before it was ready (${code}).`)));
    child.stdout.on("data", (chunk) => {
      process.stdout.write(chunk);
      output = (output + chunk).slice(-2000);
      const match = output.match(/JIS enquiry API listening on 127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
  });
}

function monitor(child, name) {
  child.once("error", (error) => {
    if (!stopping) console.error(`[dev] ${name}: ${error.message}`);
    void stop(1);
  });
  child.once("exit", (code, signal) => {
    if (stopping) return;
    console.error(`[dev] ${name} stopped (${signal || code}). Stopping the other process.`);
    void stop(code === 0 ? 0 : 1);
  });
}

try {
  if (process.argv.length > 2) throw new Error("npm run dev uses the fixed address http://localhost:3000; extra Next CLI arguments are not supported.");
  process.env.NODE_ENV = "development";
  nextEnv.loadEnvConfig(root, true);
  const env = { ...process.env, NODE_ENV: "development" };
  if (!env.CAPTCHA_SECRET) {
    env.CAPTCHA_SECRET = randomBytes(48).toString("hex");
    console.log("[dev] Using a temporary captcha signing secret for this run; no environment file was changed.");
  } else if (env.CAPTCHA_SECRET.length < 32) {
    throw new Error("CAPTCHA_SECRET must contain at least 32 characters. Update the local configuration or leave it empty for a temporary development secret.");
  }
  if (!env.ADMIN_USERS?.trim() || (env.ADMIN_SESSION_SECRET || "").length < 32) {
    console.log("[dev] Admin sign-in needs ADMIN_USERS and ADMIN_SESSION_SECRET in .env.development.local. See hosting/node/README.md#local-development; no account has been created.");
  }

  // The website and the API share one local content database, as they do on the server.
  env.CONTENT_DB_PATH ||= join(root, ".jis-admin", "content.db");
  env.CONTENT_SEED_DIR ||= join(root, "content");

  console.log("[dev] Compiling the Node API…");
  await completed(start([require.resolve("typescript/bin/tsc"), "-p", "hosting/node/tsconfig.json"], env));
  if (!stopping) {
    const api = start([fileURLToPath(new URL("../../build/node/hosting/node/server.js", import.meta.url))], { ...env, PORT: "0", JIS_ADMIN_LOCAL_ROOT: root }, "pipe");
    monitor(api, "API");
    const port = await apiPort(api);
    if (!stopping) {
      console.log("[dev] Open http://localhost:3000. Admin saves go to the local content database and show on the website at once:");
      console.log(`[dev]   ${env.CONTENT_DB_PATH} (first filled from content/; delete it to start again from content/).`);
      console.log("[dev] Website enquiries are saved privately in the local admin inbox. Automatic email and webhook notifications are disabled.");
      console.log(env.ADMIN_REPLY_SEND_IN_PREVIEW === "1"
        ? "[dev] Admin email replies are enabled when a verified sender and provider are configured."
        : "[dev] Admin replies use saved drafts and external compose links in local preview.");
      console.log("[dev] Port 3000 must be free; the website will not silently switch ports.");
      const next = start([require.resolve("next/dist/bin/next"), "dev", "--hostname", "127.0.0.1", "--port", "3000"], { ...env, JIS_DEV_API_PORT: port, NEXT_PUBLIC_SITE_URL: "http://localhost:3000" });
      monitor(next, "Next.js");
    }
  }
} catch (error) {
  if (!stopping) console.error(`[dev] ${error instanceof Error ? error.message : "Startup failed."}`);
  await stop(1);
}
