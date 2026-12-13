/** Client-side image compression (PLAN §4.1 / §9.3): long edge ≤ 1600px, JPEG 0.8. Browser only. */

export const IMAGE_MAX_EDGE = 1600;
export const IMAGE_QUALITY = 0.8;
/** Stay well under Vercel's ~4.5 MB request body limit once base64-encoded. */
const MAX_BASE64_CHARS = 3_500_000;

export type CompressedImage = { blob: Blob; base64: string; width: number; height: number };

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Fallback (older Safari): let an <img> decode it.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]+,/, ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Không nén được ảnh"))), "image/jpeg", quality),
  );
}

function drawScaled(source: CanvasImageSource, width: number, height: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt không hỗ trợ canvas");
  ctx.fillStyle = "#fff"; // transparent PNGs → white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Encodes a canvas as JPEG; re-encodes smaller if it would be too big to upload. */
export async function compressCanvas(canvas: HTMLCanvasElement): Promise<CompressedImage> {
  let current = canvas;
  let blob = await toJpeg(current, IMAGE_QUALITY);
  let base64 = await blobToBase64(blob);
  if (base64.length > MAX_BASE64_CHARS) {
    current = drawScaled(canvas, canvas.width, canvas.height, 1280);
    blob = await toJpeg(current, 0.6);
    base64 = await blobToBase64(blob);
  }
  return { blob, base64, width: current.width, height: current.height };
}

export async function compressImage(file: Blob): Promise<CompressedImage> {
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await decode(file);
  } catch {
    const heic = /hei[cf]/i.test(file.type) || (file instanceof File && /\.hei[cf]$/i.test(file.name));
    throw new Error(
      heic
        ? "Trình duyệt này không đọc được ảnh HEIC. Hãy chọn ảnh từ thư viện ảnh của iPhone (tự chuyển sang JPEG) hoặc đổi sang JPEG/PNG."
        : "Không đọc được ảnh này.",
    );
  }
  const width = "naturalWidth" in source ? source.naturalWidth : source.width;
  const height = "naturalHeight" in source ? source.naturalHeight : source.height;
  const canvas = drawScaled(source, width, height, IMAGE_MAX_EDGE);
  if ("close" in source) source.close();
  return compressCanvas(canvas);
}
