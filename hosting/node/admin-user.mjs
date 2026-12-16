// Creates an admin dashboard account for ADMIN_USERS in /etc/jis-group.env.
//   npm run admin:user -- <username> [--role admin|editor] [--2fa]
// Prints `username:role:hash[:secret]`. Roles: admin manages everything; editor manages blog posts only.
// --2fa adds two-step sign-in: the printed setup key goes into an authenticator app (Google
// Authenticator, Microsoft Authenticator, 1Password…), which then shows the 6-digit sign-in codes.
// The password is read without echo (or from stdin when piped) and is never stored.
// Must match server/admin-auth.ts (PBKDF2-SHA256, 600,000 iterations; TOTP SHA-1, 6 digits, 30 s).
import { pbkdf2Sync, randomBytes } from "node:crypto";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const username = (args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--role") || "").toLowerCase();
const role = option("--role") || "admin";
if (!/^[a-z0-9][a-z0-9._-]{0,31}$/.test(username) || !["admin", "editor"].includes(role)) {
  console.error("Usage: npm run admin:user -- <username> [--role admin|editor] [--2fa]");
  console.error("  username: letters, numbers, . _ -; up to 32 characters. Role defaults to admin.");
  process.exit(1);
}

function ask(prompt) {
  const { stdin, stderr } = process;
  if (!stdin.isTTY) {
    return new Promise((resolve) => {
      let data = "";
      stdin.setEncoding("utf8");
      stdin.on("data", (c) => (data += c));
      stdin.on("end", () => resolve(data.split(/\r?\n/)[0]));
    });
  }
  return new Promise((resolve) => {
    let value = "";
    stderr.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chars) => {
      for (const ch of chars) {
        if (ch === "\u0003") process.exit(130); // Ctrl+C
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          stderr.write("\n");
          return resolve(value);
        }
        value = ch === "\u007f" || ch === "\b" ? value.slice(0, -1) : value + ch;
      }
    };
    stdin.on("data", onData);
  });
}

const password = await ask(`Password for ${username}: `);
if (process.stdin.isTTY && (await ask("Repeat password: ")) !== password) {
  console.error("The passwords do not match.");
  process.exit(1);
}
if (password.length < 12 || password.length > 200) {
  console.error("Use a password of 12 to 200 characters.");
  process.exit(1);
}

const iterations = 600_000;
const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, iterations, 32, "sha256");
let entry = `${username}:${role}:pbkdf2_sha256.${iterations}.${salt.toString("base64url")}.${hash.toString("base64url")}`;

if (flag("--2fa")) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const secret = Array.from(randomBytes(20), (b) => b)
    .reduce((acc, b) => acc + b.toString(2).padStart(8, "0"), "")
    .match(/.{1,5}/g)
    .map((bits) => alphabet[parseInt(bits.padEnd(5, "0"), 2)])
    .join("");
  entry += `:${secret}`;
  const label = encodeURIComponent(`JIS Admin:${username}`);
  console.error("\nTwo-step sign-in: add this account to an authenticator app.");
  console.error(`  Setup key: ${secret.match(/.{1,4}/g).join(" ")}  (time-based)`);
  console.error(`  Or open:   otpauth://totp/${label}?secret=${secret}&issuer=JIS%20Admin`);
  console.error("Keep the key private: anyone with it and the password can sign in.\n");
}
console.log(entry);
