import { Suspense } from "react";
import ReportView from "@/components/report/ReportView";

export const metadata = { title: "Research report" };

export default function Page() {
  return (
    <Suspense fallback={<p className="hint">Loading report…</p>}>
      <ReportView />
    </Suspense>
  );
}
