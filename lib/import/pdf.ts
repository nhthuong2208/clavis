/** pdf.js wrapper (browser only, loaded on demand). Assets come from /public/pdfjs (see scripts/). */
import type { PDFDocumentProxy } from "pdfjs-dist";

const ASSETS = "/pdfjs";

async function lib() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `${ASSETS}/pdf.worker.min.mjs`;
  return pdfjs;
}

export type PdfDocument = PDFDocumentProxy;

export async function openPdf(file: File): Promise<PdfDocument> {
  const pdfjs = await lib();
  try {
    return await pdfjs.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      cMapUrl: `${ASSETS}/cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${ASSETS}/standard_fonts/`,
      iccUrl: `${ASSETS}/iccs/`,
      wasmUrl: `${ASSETS}/wasm/`,
    }).promise;
  } catch (e) {
    const name = e instanceof Error ? e.name : "";
    throw new Error(
      name === "PasswordException" ? "PDF có mật khẩu, hãy bỏ mật khẩu rồi thử lại." : "Không mở được file PDF này.",
    );
  }
}

/** Extractable text of one page (1-based); empty for scanned pages. */
export async function pageText(doc: PdfDocument, pageNumber: number): Promise<string> {
  const page = await doc.getPage(pageNumber);
  const content = await page.getTextContent();
  let text = "";
  for (const item of content.items) {
    if (!("str" in item)) continue;
    text += item.str + (item.hasEOL ? "\n" : "");
  }
  page.cleanup();
  return text.replace(/[ \t]+\n/g, "\n").trim();
}

/** Renders one page so that its long edge is about `maxEdge` px. */
export async function renderPage(doc: PdfDocument, pageNumber: number, maxEdge: number): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: maxEdge / Math.max(base.width, base.height) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt không hỗ trợ canvas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  page.cleanup();
  return canvas;
}

/** Frees the worker and memory of a document that is no longer needed. */
export async function closePdf(doc: PdfDocument) {
  await doc.loadingTask.destroy().catch(() => undefined);
}
