/** Browser helper for the /api/ai/* routes: JSON in/out, Vietnamese error messages. */
export class AIRequestError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export async function callAI<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AIRequestError("Mất kết nối mạng.");
  }
  // An expired session is redirected to /login by the proxy (HTML, not JSON).
  if (res.redirected || !res.headers.get("content-type")?.includes("application/json")) {
    throw new AIRequestError("Phiên đăng nhập đã hết, hãy tải lại trang và đăng nhập.", undefined, 401);
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!res.ok) throw new AIRequestError(data.error ?? `Lỗi ${res.status}`, data.code, res.status);
  return data;
}
