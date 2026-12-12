import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-baseline gap-1.5 font-semibold tracking-tight", className)}>
      <span className="font-han text-primary">钥</span>
      <span>CLAVIS</span>
    </span>
  );
}
