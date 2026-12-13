import { PageHeader } from "@/components/layout/page-header";
import { TodayDashboard } from "./today-dashboard";

export default function TodayPage() {
  return (
    <>
      <PageHeader title="Hôm nay" description="Thẻ cần ôn, từ mới và tiến độ của bạn." />
      <TodayDashboard />
    </>
  );
}
