// Run right after `opennextjs-cloudflare build`. OpenNext copies every value
// from the .env* files (.env.local included) into .open-next/cloudflare/next-env.mjs,
// which is bundled into the Worker code. Keep only NEXT_PUBLIC_* there: server
// secrets must be Worker secrets (wrangler secret put ... --env dev), never code.
import { readFile, writeFile } from "node:fs/promises";

const file = new URL("../.open-next/cloudflare/next-env.mjs", import.meta.url);
const env = await import(`${file.href}?t=${Date.now()}`);
let dropped = 0;
const out = ["// Stripped by scripts/cf-strip-env.mjs: NEXT_PUBLIC_* only."];
for (const mode of ["production", "development", "test"]) {
  const kept = Object.fromEntries(Object.entries(env[mode] || {}).filter(([key]) => key.startsWith("NEXT_PUBLIC_")));
  dropped += Object.keys(env[mode] || {}).length - Object.keys(kept).length;
  out.push(`export const ${mode} = ${JSON.stringify(kept)};`);
}
await writeFile(file, out.join("\n") + "\n");
const check = await readFile(file, "utf8");
if (!check.includes("Stripped by")) throw new Error("next-env.mjs was not rewritten");
console.log(`cf-strip-env: kept NEXT_PUBLIC_* only, removed ${dropped} other value(s) from the Worker bundle.`);
