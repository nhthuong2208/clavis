import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Kho từ" };

export default function LibraryPage() {
  return (
    <>
      <PageHeader title="Kho từ" description="Toàn bộ từ vựng đã nạp." />
      <ComingSoon phase={2}>Tìm kiếm, lọc, xem và sửa từ.</ComingSoon>
    </>
  );
}
