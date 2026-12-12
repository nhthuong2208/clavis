import type { Metadata } from "next";
import { Suspense } from "react";
import { LogOutIcon } from "lucide-react";
import { ComingSoon, PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { signOut } from "@/lib/auth/actions";
import { requireOwner } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Cài đặt" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Cài đặt" />
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Tài khoản</CardTitle>
            <CardDescription>
              <Suspense fallback={<span>Đang tải…</span>}>
                <AccountEmail />
              </Suspense>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={signOut}>
              <Button type="submit" variant="outline">
                <LogOutIcon /> Đăng xuất
              </Button>
            </form>
          </CardContent>
        </Card>
        <ComingSoon phase={2}>Trình độ, số từ mới/ngày, retention, loại thẻ.</ComingSoon>
        <ComingSoon phase={3}>Bảng định tuyến AI và thống kê chi phí.</ComingSoon>
      </div>
    </>
  );
}

async function AccountEmail() {
  const owner = await requireOwner();
  return <span>Đăng nhập bằng {owner.email}</span>;
}
