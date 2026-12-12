import { Badge } from "@/components/ui/badge";
import { WORD_STATUS_LABEL, type WordStatus } from "@/lib/srs/status";
import { cn } from "@/lib/utils";

const STATUS_CLASS: Record<WordStatus, string> = {
  new: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  learning: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  remembering: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  mastered: "bg-primary/10 text-primary",
};

export function WordStatusBadge({ status, className }: { status: WordStatus; className?: string }) {
  return <Badge className={cn(STATUS_CLASS[status], className)}>{WORD_STATUS_LABEL[status]}</Badge>;
}
