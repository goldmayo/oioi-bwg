import { analyticsNumber } from "../_lib/analytics";

import { DashboardNotificationsLink } from "./dashboard-notifications-link";

export function DashboardContent({ publishedGuideCount }: { publishedGuideCount: number }) {
  return (
    <p className="text-2xl font-semibold tracking-tight tabular-nums lg:text-[32px]">
      <span className="sr-only">현재 공개 중인 응원법 </span>
      {analyticsNumber.format(publishedGuideCount)}
      <span className="ms-1 text-base font-medium">개</span>
    </p>
  );
}

export function DashboardJobs() {
  return <DashboardNotificationsLink />;
}
