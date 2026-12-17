import {
  HouseIcon,
  LibraryBigIcon,
  MapIcon,
  PenLineIcon,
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

/** Desktop sidebar only; on mobile they are reached from the Today page (and Kho từ for the HSK roadmap). */
export const EXTRA_NAV: NavItem[] = [
  { href: "/write", label: "Luyện chữ", icon: PenLineIcon },
  { href: "/hsk", label: "Lộ trình HSK", icon: MapIcon },
];

/** On mobile, Settings sits in the top-right corner instead. */
export const SETTINGS_NAV: NavItem = { href: "/settings", label: "Cài đặt", icon: SettingsIcon };

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
