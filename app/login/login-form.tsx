"use client";

import { Suspense, useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { MailCheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sendMagicLink, type LoginState } from "@/lib/auth/actions";

const URL_ERRORS: Record<string, string> = {
  not_allowed: "Email này không được phép đăng nhập.",
};

/** Error passed via ?error=… (from proxy.ts). Reads the URL, so it sits in <Suspense>. */
function UrlError() {
  const message = URL_ERRORS[useSearchParams().get("error") ?? ""];
  return message ? <p className="text-destructive text-sm">{message}</p> : null;
}

export function LoginForm() {
  const [sendState, sendAction, sending] = useActionState<LoginState, FormData>(sendMagicLink, {
    status: "idle",
  });
  const sentTo = sendState.status === "sent" ? sendState.email : undefined;

  if (sentTo) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MailCheckIcon className="size-5" /> Kiểm tra email
          </CardTitle>
          <CardDescription>
            Đã gửi liên kết đăng nhập tới <strong className="text-foreground">{sentTo}</strong>.
            Mở email và bấm vào liên kết — mở trên máy tính hay điện thoại đều được.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Đăng nhập</CardTitle>
        <CardDescription>Nhận liên kết đăng nhập qua email. Không cần mật khẩu.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={sendAction} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              defaultValue={sendState.status === "error" ? sendState.email : undefined}
              placeholder="ban@example.com"
            />
          </div>
          {sendState.status === "error" ? (
            <p className="text-destructive text-sm">{sendState.message}</p>
          ) : (
            <Suspense>
              <UrlError />
            </Suspense>
          )}
          <Button type="submit" className="w-full" disabled={sending}>
            {sending ? "Đang gửi…" : "Gửi liên kết đăng nhập"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
