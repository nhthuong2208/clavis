"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

/**
 * Magic-link landing page (implicit flow). Supabase redirects here with
 * `#access_token=…&refresh_token=…` (or `#error=…`). The fragment never reaches
 * the server, so we read it here, store the session in cookies, then do a full
 * navigation so proxy.ts re-checks that the user is APP_OWNER_EMAIL.
 */
export function AuthCallback() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    // Remove tokens from the address bar / history right away.
    window.history.replaceState(null, "", window.location.pathname);

    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");

    if (params.get("error") || !accessToken || !refreshToken) {
      const expired = params.get("error_code") === "otp_expired";
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to the URL once on mount
      setError(
        expired
          ? "Liên kết đã hết hạn hoặc đã được dùng. Hãy gửi lại."
          : "Liên kết không hợp lệ. Hãy gửi lại.",
      );
      return;
    }

    createClient()
      .auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
      .then(({ error }) => {
        if (error) setError("Không đăng nhập được. Hãy gửi lại liên kết.");
        else window.location.replace("/");
      });
  }, []);

  if (!error) {
    return <p className="text-muted-foreground text-sm">Đang đăng nhập…</p>;
  }
  return (
    <div className="space-y-3 text-center">
      <p className="text-destructive text-sm">{error}</p>
      <Link href="/login" className="text-primary text-sm font-medium underline-offset-4 hover:underline">
        Quay lại trang đăng nhập
      </Link>
    </div>
  );
}
