import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Nạp từ" };

export default function ImportPage() {
  return (
    <>
      <PageHeader title="Nạp từ" description="Gõ tay, dán, ảnh hoặc PDF — tất cả về một kho." />
      <ComingSoon phase={2}>Nhập tay / dán / CSV, lọc trùng và màn hình duyệt.</ComingSoon>
    </>
  );
}
