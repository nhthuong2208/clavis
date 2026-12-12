import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { ImportFlow } from "./import-flow";

export const metadata: Metadata = { title: "Nạp từ" };

export default function ImportPage() {
  return (
    <>
      <PageHeader title="Nạp từ" description="Gõ tay, dán hoặc chọn file — tự lọc trùng trước khi lưu." />
      <ImportFlow />
    </>
  );
}
