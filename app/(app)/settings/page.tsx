import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { LogOutIcon } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { availableProviders } from "@/lib/ai/keys";
import { signOut } from "@/lib/auth/actions";
import { requireOwner } from "@/lib/auth/session";
import { AiSettings } from "./ai-settings";
import { AiUsage } from "./ai-usage";
import { DataSettings } from "./data-settings";
import { FsrsSettings } from "./fsrs-settings";
import { HskGlossSettings } from "./hsk-gloss-settings";
import { StorageUsageCard } from "./storage-usage";
import { StudySettingsForm } from "./study-settings-form";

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
        <StudySettingsForm />
        <FsrsSettings />
        <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
          <AiSection />
        </Suspense>
        <HskGlossSettings />
        <AiUsage />
        <StorageUsageCard />
        <DataSettings />
      </div>
    </>
  );
}

async function AccountEmail() {
  const owner = await requireOwner();
  return <span>Đăng nhập bằng {owner.email}</span>;
}

async function AiSection() {
  // Read keys at request time so a newly added env var shows up without a rebuild.
  await connection();
  await requireOwner();
  return <AiSettings available={availableProviders()} />;
}
