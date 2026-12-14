import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HSK_LEVELS, hskLabel, isHskLevel } from "@/lib/hsk/levels";
import { HskLevelView } from "./hsk-level-view";

export function generateStaticParams() {
  return HSK_LEVELS.map((level) => ({ level }));
}

export async function generateMetadata({ params }: PageProps<"/hsk/[level]">): Promise<Metadata> {
  const { level } = await params;
  return { title: isHskLevel(level) ? hskLabel(level) : "Lộ trình HSK" };
}

export default async function HskLevelPage({ params }: PageProps<"/hsk/[level]">) {
  const { level } = await params;
  if (!isHskLevel(level)) notFound();
  return <HskLevelView level={level} />;
}
