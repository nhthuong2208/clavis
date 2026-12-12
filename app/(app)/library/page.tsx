import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { LibraryView } from "./library-view";

export const metadata: Metadata = { title: "Kho từ" };

export default function LibraryPage() {
  return (
    <>
      <PageHeader title="Kho từ" description="Toàn bộ từ vựng đã nạp." />
      <LibraryView />
    </>
  );
}
