import { ComingSoon, PageHeader } from "@/components/layout/page-header";
import { TodaySummary } from "./today-summary";

export default function TodayPage() {
  return (
    <>
      <PageHeader title="Hôm nay" description="Thẻ cần ôn, từ mới và tiến độ của bạn." />
      <div className="space-y-6">
        <TodaySummary />
        <ComingSoon phase={6}>Từ của ngày, chuỗi ngày học, biểu đồ và dự báo lượng ôn.</ComingSoon>
      </div>
    </>
  );
}
