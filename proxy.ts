import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Everything except static assets, pdf.js assets and image optimisation.
    "/((?!_next/static|_next/image|pdfjs/|hanzi-data/|icons/|sw\\.js|favicon.ico|manifest.webmanifest|icon.*|apple-icon.*|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
