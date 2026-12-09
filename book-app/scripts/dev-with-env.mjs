// Starts `next dev` with the variables from another env file, e.g. `.env.demo`.
// Usage: node scripts/dev-with-env.mjs .env.demo
// Variables set here win over the ones in .env (Next.js never overrides existing ones).
import { spawn } from "node:child_process";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/dev-with-env.mjs <env file>");
  process.exit(1);
}
process.loadEnvFile(file);

const child = spawn(process.execPath, ["./node_modules/next/dist/bin/next", "dev"], {
  stdio: "inherit",
  env: process.env,
});
child.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
