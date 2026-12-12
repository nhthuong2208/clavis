import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Ngữ cảnh" };

export default function ContextPage() {
  return (
    <>
      <PageHeader title="Ngữ cảnh" description="Học từ qua cụm, câu và tình huống." />
      <ComingSoon phase={5}>Phân biệt từ dễ nhầm, luyện dịch Việt → Trung, hội thoại tình huống.</ComingSoon>
    </>
  );
}
