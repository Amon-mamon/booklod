// Last step of `npm run cf:build`: proves no server secret ships in the Worker.
// 1. .open-next/cloudflare/next-env.mjs holds NEXT_PUBLIC_* keys only.
// 2. No non-public value (>= 8 chars) from any .env* / .dev.vars* file in this
//    folder appears in any file under .open-next/.
// 3. No .env* file or source map (*.map) is among the public static assets.
// Exits non-zero on any finding. Prints variable NAMES and file paths only, never values.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, ".open-next");
const problems = [];

if (!existsSync(out)) {
  console.error("cf-verify-env: .open-next/ is missing; run the OpenNext build first.");
  process.exit(1);
}

// 1. Keys in next-env.mjs.
const nextEnv = await import(`${new URL(`file://${path.join(out, "cloudflare/next-env.mjs")}`).href}?t=${Date.now()}`);
for (const mode of ["production", "development", "test"]) {
  for (const key of Object.keys(nextEnv[mode] || {})) {
    if (!key.startsWith("NEXT_PUBLIC_")) problems.push(`next-env.mjs (${mode}) still contains ${key}`);
  }
}

// 2. Non-public values from every env file in the app folder.
function parseEnv(text) {
  const vars = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    let value = match[2];
    const quoted = /^(['"`])(.*)\1$/.exec(value);
    if (quoted) value = quoted[2];
    else value = value.replace(/\s+#.*$/, "");
    vars.push([match[1], value]);
  }
  return vars;
}
const envFiles = readdirSync(root).filter((name) => /^\.env(\..+)?$|^\.dev\.vars(\..+)?$/.test(name) && statSync(path.join(root, name)).isFile());
const secrets = [];
for (const file of envFiles) {
  for (const [name, value] of parseEnv(readFileSync(path.join(root, file), "utf8"))) {
    if (!name.startsWith("NEXT_PUBLIC_") && value.length >= 8) secrets.push({ name, file, value: Buffer.from(value) });
  }
}

function walk(dir, files = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (entry.isFile()) files.push(full);
  }
  return files;
}
const files = walk(out);
for (const file of files) {
  const data = readFileSync(file);
  for (const secret of secrets) {
    if (data.includes(secret.value)) problems.push(`${secret.name} (from ${secret.file}) found in ${path.relative(root, file)}`);
  }
}

// 3. Nothing private among the public static assets.
const assets = path.join(out, "assets");
if (existsSync(assets)) {
  for (const file of walk(assets)) {
    const name = path.basename(file);
    if (/^\.env/.test(name) || /^\.dev\.vars/.test(name) || name.endsWith(".map")) {
      problems.push(`public asset must not ship: ${path.relative(root, file)}`);
    }
  }
}

if (problems.length > 0) {
  console.error("cf-verify-env: FAILED. Do not deploy this build.");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(
  `cf-verify-env: OK. next-env.mjs has NEXT_PUBLIC_* only; ${secrets.length} server value(s) from ${envFiles.length} env file(s) checked against ${files.length} output files; no .env or .map in public assets.`,
);
