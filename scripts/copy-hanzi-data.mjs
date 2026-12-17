// Copies the Hanzi Writer stroke data (one JSON file per character, from hanzi-writer-data,
// Arphic Public License) into public/hanzi-data so the app serves it itself and the service
// worker can cache it for offline use (PLAN §11.6). Runs on postinstall; public/hanzi-data is git-ignored.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let root;
try {
  root = dirname(require.resolve("hanzi-writer-data/package.json"));
} catch {
  console.warn("[hanzi] hanzi-writer-data not installed, skipping");
  process.exit(0);
}

const out = join(process.cwd(), "public", "hanzi-data");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
let n = 0;
for (const file of readdirSync(root)) {
  if (!file.endsWith(".json") || file === "package.json" || [...file.slice(0, -5)].length !== 1) continue;
  cpSync(join(root, file), join(out, file));
  n++;
}
for (const license of ["ARPHICPL.TXT", "LICENSE"]) {
  if (existsSync(join(root, license))) cpSync(join(root, license), join(out, license));
}
console.log(`[hanzi] ${n} characters copied to public/hanzi-data`);
