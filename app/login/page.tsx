import type { Metadata } from "next";
import { Logo } from "@/components/layout/logo";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Đăng nhập" };

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-8">
        <div className="space-y-2 text-center">
          <Logo className="justify-center text-3xl" />
          <p className="text-muted-foreground text-sm">Unlock your words in context.</p>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
