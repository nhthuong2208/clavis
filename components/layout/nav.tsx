"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { EXTRA_NAV, MAIN_NAV, SETTINGS_NAV, isActive } from "./nav-items";

/** Desktop sidebar links (all sections). */
export function SidebarNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Điều hướng chính" className="flex flex-col gap-1">
      {[...MAIN_NAV, ...EXTRA_NAV, SETTINGS_NAV].map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
              active
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon className="size-5" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Mobile bottom bar (5 main sections). */
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Điều hướng chính"
      className="bg-background/95 supports-backdrop-filter:bg-background/80 fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {MAIN_NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <Icon className="size-5" strokeWidth={active ? 2.4 : 2} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Mobile top-right settings shortcut. */
export function SettingsLink() {
  const pathname = usePathname();
  const active = isActive(pathname, SETTINGS_NAV.href);
  const Icon = SETTINGS_NAV.icon;
  return (
    <Link
      href={SETTINGS_NAV.href}
      aria-label={SETTINGS_NAV.label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "hover:bg-muted inline-flex size-11 items-center justify-center rounded-lg transition-colors",
        active ? "text-primary" : "text-foreground",
      )}
    >
      <Icon className="size-5" />
    </Link>
  );
}
