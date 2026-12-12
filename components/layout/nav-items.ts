import {
  HouseIcon,
  LibraryBigIcon,
  MessagesSquareIcon,
  RepeatIcon,
  SettingsIcon,
  SquarePlusIcon,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };

/** Main sections. On mobile these 5 live in the bottom bar. */
export const MAIN_NAV: NavItem[] = [
  { href: "/", label: "Hôm nay", icon: HouseIcon },
  { href: "/review", label: "Ôn tập", icon: RepeatIcon },
  { href: "/import", label: "Nạp từ", icon: SquarePlusIcon },
  { href: "/library", label: "Kho từ", icon: LibraryBigIcon },
  { href: "/context", label: "Ngữ cảnh", icon: MessagesSquareIcon },
];

/** On mobile, Settings sits in the top-right corner instead. */
export const SETTINGS_NAV: NavItem = { href: "/settings", label: "Cài đặt", icon: SettingsIcon };

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
