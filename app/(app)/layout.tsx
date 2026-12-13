import Link from "next/link";
import { LogOutIcon } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { BottomNav, SettingsLink, SidebarNav } from "@/components/layout/nav";
import { EnrichQueueProvider } from "@/components/enrich/enrich-queue";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { OfflineSync } from "@/components/pwa/offline-sync";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth/actions";

// Access control happens in proxy.ts (redirect) and in Postgres RLS (data).
// This layout stays static so it can be part of the prerendered shell.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <EnrichQueueProvider>
    <OfflineSync />
    <div className="min-h-dvh md:flex">
      {/* Desktop sidebar */}
      <aside className="bg-sidebar sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r p-4 md:flex">
        <Link href="/" className="mb-6 px-3 py-2 text-xl">
          <Logo />
        </Link>
        <SidebarNav />
        <div className="mt-auto flex items-center justify-between gap-2 px-1">
          <ThemeToggle />
          <form action={signOut}>
            <Button type="submit" variant="ghost" size="sm">
              <LogOutIcon /> Đăng xuất
            </Button>
          </form>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="bg-background/95 supports-backdrop-filter:bg-background/80 sticky top-0 z-40 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center justify-between border-b pt-[env(safe-area-inset-top)] pr-1 pl-4 backdrop-blur md:hidden">
        <Link href="/" className="text-lg">
          <Logo />
        </Link>
        <div className="flex items-center">
          <ThemeToggle />
          <SettingsLink />
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-6 pb-[calc(5rem+env(safe-area-inset-bottom))] md:px-8 md:pt-10 md:pb-10">
        {children}
      </main>

      <BottomNav />
    </div>
    </EnrichQueueProvider>
  );
}
