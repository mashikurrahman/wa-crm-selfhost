// Builds an upload-ready bundle for Linux shared hosting (cPanel "Setup Node.js App", Node 22).
// Usage: node cpanel/make-bundle.mjs https://your-site.example.com
// Output: bundle.tar.gz in the project folder. Upload it to the app folder on the server and extract it there.
// Works on Windows, macOS and Linux. It never copies .env files, and it stops if a secret ends up in the bundle.
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const site = process.argv[2];
if (!site || !/^https?:\/\//.test(site)) { console.error("Usage: node cpanel/make-bundle.mjs https://your-site.example.com"); process.exit(1); }
const APP = process.cwd(), OUT = path.join(APP, ".bundle"), TGZ = path.join(APP, "bundle.tar.gz");
const run = (cmd, cwd = APP, env = process.env) => execSync(cmd, { cwd, env, stdio: "inherit" });

// NEXT_PUBLIC_* values are baked in at build time, so build with the real address.
if (!process.env.SKIP_BUILD) run("npm run build", APP, { ...process.env, NEXT_PUBLIC_SITE_URL: site });

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(path.join(APP, ".next/standalone"), OUT, { recursive: true });
fs.cpSync(path.join(APP, ".next/static"), path.join(OUT, ".next/static"), { recursive: true });
if (fs.existsSync(path.join(APP, "public"))) fs.cpSync(path.join(APP, "public"), path.join(OUT, "public"), { recursive: true });

// Next copies .env files into the standalone folder. Secrets belong only in the server's own .env.production.
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk(OUT)) if (path.basename(f).startsWith(".env")) { fs.rmSync(f); console.log("removed", path.relative(OUT, f)); }

// The image library "sharp" ships a binary for the computer that built it. Swap in the Linux one.
const img = path.join(OUT, "node_modules/@img");
const sharpPkg = path.join(APP, "node_modules/sharp/package.json");
if (fs.existsSync(img) && fs.existsSync(sharpPkg)) {
  const ver = JSON.parse(fs.readFileSync(sharpPkg, "utf8")).version;
  for (const d of fs.readdirSync(img)) if (/win32|darwin/.test(d)) fs.rmSync(path.join(img, d), { recursive: true });
  const tmp = path.join(APP, ".bundle-tmp");
  fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp);
  run(`npm pack @img/sharp-linux-x64@${ver} @img/sharp-libvips-linux-x64`, tmp);
  for (const t of fs.readdirSync(tmp).filter((f) => f.endsWith(".tgz"))) {
    const name = t.includes("libvips") ? "sharp-libvips-linux-x64" : "sharp-linux-x64";
    fs.mkdirSync(path.join(img, name), { recursive: true });
    // Relative paths: some tar builds read "C:" as a remote host.
    run(`tar -xzf "${path.relative(path.join(img, name), path.join(tmp, t))}" --strip-components=1`, path.join(img, name));
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("sharp", ver, "swapped to linux-x64");
}

// Stop if the server-only key leaked into the bundle.
const envFile = [".env.local", ".env.production", ".env"].map((f) => path.join(APP, f)).find(fs.existsSync);
const secret = envFile && fs.readFileSync(envFile, "utf8").match(/^SUPABASE_SERVICE_ROLE_KEY=(.+)$/m)?.[1]?.trim();
if (secret && secret.length > 20) {
  const leaks = walk(OUT).filter((f) => fs.readFileSync(f).includes(secret));
  if (leaks.length) { console.error("SECRET FOUND IN:", leaks.map((f) => path.relative(OUT, f))); process.exit(1); }
}

fs.rmSync(TGZ, { force: true });
run(`tar -czf "${path.relative(OUT, TGZ)}" .`, OUT);
console.log(`bundle ready: ${TGZ} (${(fs.statSync(TGZ).size / 1e6).toFixed(1)} MB)`);
