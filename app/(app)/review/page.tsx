import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Ôn tập" };

export default function ReviewPage() {
  return (
    <>
      <PageHeader title="Ôn tập" description="Ôn theo lịch lặp lại ngắt quãng (FSRS)." />
      <ComingSoon phase={2}>Phiên ôn thẻ Nhận diện và Nhớ lại.</ComingSoon>
    </>
  );
}
