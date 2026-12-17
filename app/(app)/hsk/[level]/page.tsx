import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FILE_GROUP, HSK_LEVELS, groupLabel, isRoadmapGroup } from "@/lib/hsk/levels";
import { HskLevelView } from "./hsk-level-view";

export function generateStaticParams() {
  return [...HSK_LEVELS, FILE_GROUP].map((level) => ({ level }));
}

export async function generateMetadata({ params }: PageProps<"/hsk/[level]">): Promise<Metadata> {
  const { level } = await params;
  return { title: isRoadmapGroup(level) ? groupLabel(level) : "Lộ trình HSK" };
}

export default async function HskLevelPage({ params }: PageProps<"/hsk/[level]">) {
  const { level } = await params;
  if (!isRoadmapGroup(level)) notFound();
  return <HskLevelView level={level} />;
}
