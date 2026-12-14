import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { HskOverview } from "./hsk-overview";

export const metadata: Metadata = { title: "Lộ trình HSK" };

export default function HskPage() {
  return (
    <>
      <PageHeader title="Lộ trình HSK" description="Từ vựng HSK 3.0 (đề cương 2025), theo từng cấp." />
      <HskOverview />
    </>
  );
}
