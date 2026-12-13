// Copies the pdf.js worker, CMaps (CJK text), standard fonts, ICC profiles and wasm decoders
// from the installed pdfjs-dist into public/pdfjs, so they always match the library version.
// Runs on postinstall (also on Vercel). public/pdfjs is git-ignored.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let root;
try {
  root = dirname(require.resolve("pdfjs-dist/package.json"));
} catch {
  console.warn("[pdfjs] pdfjs-dist not installed, skipping asset copy");
  process.exit(0);
}

const out = join(process.cwd(), "public", "pdfjs");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, "build", "pdf.worker.min.mjs"), join(out, "pdf.worker.min.mjs"));
for (const dir of ["cmaps", "standard_fonts", "iccs", "wasm"]) {
  if (existsSync(join(root, dir))) cpSync(join(root, dir), join(out, dir), { recursive: true });
}
console.log("[pdfjs] assets copied to public/pdfjs");
