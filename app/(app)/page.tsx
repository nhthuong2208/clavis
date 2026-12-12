import { ComingSoon, PageHeader } from "@/components/layout/page-header";

export default function TodayPage() {
  return (
    <>
      <PageHeader title="Hôm nay" description="Thẻ cần ôn, từ mới và tiến độ của bạn." />
      <ComingSoon phase={6}>Số thẻ cần ôn, từ của ngày, thống kê và biểu đồ.</ComingSoon>
    </>
  );
}
