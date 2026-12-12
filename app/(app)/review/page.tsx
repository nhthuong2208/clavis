import type { Metadata } from "next";
import { ReviewSession } from "./review-session";

export const metadata: Metadata = { title: "Ôn tập" };

export default function ReviewPage() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="sr-only">Ôn tập</h1>
      <ReviewSession />
    </div>
  );
}
