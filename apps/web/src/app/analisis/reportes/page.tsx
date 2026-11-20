import { AnalysisContent } from "@/components/registry/AnalysisContent";

import { readReportFilters } from "@/lib/registry-api";

export const metadata = { title: "Reportes" };
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <AnalysisContent title="Reportes" initialFilters={readReportFilters(await searchParams)} />;
}
