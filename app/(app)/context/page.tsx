import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { ContextHub } from "./context-hub";

export const metadata: Metadata = { title: "Ngữ cảnh" };

export default function ContextPage() {
  return (
    <>
      <PageHeader title="Ngữ cảnh" description="Phân biệt từ dễ nhầm, luyện dịch theo cụm, hội thoại tình huống." />
      <ContextHub />
    </>
  );
}
