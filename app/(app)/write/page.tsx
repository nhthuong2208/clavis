import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { WriteSession } from "./write-session";

export const metadata: Metadata = { title: "Luyện chữ" };

export default function WritePage() {
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Luyện chữ" description="Nhìn nghĩa → ra chữ Hán. Dạng bài khó dần theo mức nhớ." />
      <WriteSession />
    </div>
  );
}
