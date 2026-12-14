import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HSK_LEVELS, hskLabel, isHskLevel } from "@/lib/hsk/levels";
import { HskTriage } from "./hsk-triage";

export function generateStaticParams() {
  return HSK_LEVELS.map((level) => ({ level }));
}

export async function generateMetadata({ params }: PageProps<"/hsk/[level]/triage">): Promise<Metadata> {
  const { level } = await params;
  return { title: isHskLevel(level) ? `Lướt nhanh ${hskLabel(level)}` : "Lướt nhanh" };
}

export default async function HskTriagePage({ params }: PageProps<"/hsk/[level]/triage">) {
  const { level } = await params;
  if (!isHskLevel(level)) notFound();
  return <HskTriage level={level} />;
}
