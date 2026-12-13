"use client";

import { useState } from "react";
import { LanguagesIcon, MessagesSquareIcon, SplitIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { CompareTool } from "./compare-tool";
import { DialogTool } from "./dialog-tool";
import { DrillTool } from "./drill-tool";

const TOOLS = [
  { id: "compare", label: "Phân biệt", icon: SplitIcon },
  { id: "drill", label: "Luyện dịch", icon: LanguagesIcon },
  { id: "dialog", label: "Hội thoại", icon: MessagesSquareIcon },
] as const;
type Tool = (typeof TOOLS)[number]["id"];

/** PLAN §4.3 — the Context page: three AI-assisted tools, each with its saved notes. */
export function ContextHub() {
  const [tool, setTool] = useState<Tool>("compare");
  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Công cụ" className="bg-muted grid grid-cols-3 gap-1 rounded-lg p-1">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tool === t.id}
            onClick={() => setTool(t.id)}
            className={cn(
              "flex min-h-11 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors md:min-h-9",
              tool === t.id ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <t.icon className="size-4" />
            {t.label}
          </button>
        ))}
      </div>
      {tool === "compare" && <CompareTool />}
      {tool === "drill" && <DrillTool />}
      {tool === "dialog" && <DialogTool />}
    </div>
  );
}
