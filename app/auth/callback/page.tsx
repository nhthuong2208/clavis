import type { Metadata } from "next";
import { AuthCallback } from "./auth-callback";

export const metadata: Metadata = { title: "Đang đăng nhập" };

export default function AuthCallbackPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <AuthCallback />
    </main>
  );
}
