import { Badge } from "@/components/ui/badge";
import type { WordListStatus } from "@/lib/db/types";
import { LIST_STATUS_LABEL } from "@/lib/db/word-status";
import { hskLabel, isHskLevel } from "@/lib/hsk/levels";
import { cn } from "@/lib/utils";

/** Badge for words outside the review flow (catalog / ignored) and for "known". */
export function ListStatusBadge({ status, className }: { status: WordListStatus; className?: string }) {
  return (
    <Badge
      variant={status === "known" ? "secondary" : "outline"}
      className={cn(status === "ignored" && "text-muted-foreground line-through", className)}
    >
      {LIST_STATUS_LABEL[status]}
    </Badge>
  );
}

/** "HSK4" / "Ngoài HSK". */
export function HskLevelBadge({ level, className }: { level: string | null; className?: string }) {
  return (
    <Badge variant="outline" className={cn("text-muted-foreground font-normal", className)}>
      {isHskLevel(level) ? hskLabel(level) : "Ngoài HSK"}
    </Badge>
  );
}
