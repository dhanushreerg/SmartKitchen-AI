import { DashboardClient } from "@/components/dashboard/dashboard-client";
import { Suspense } from "react";

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-muted">Loading dashboard…</div>}>
      <DashboardClient />
    </Suspense>
  );
}
