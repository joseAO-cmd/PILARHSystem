import { MonthlyReportContent } from "@/components/registry/AnalysisContent";

export const metadata = { title: "Reporte mensual" };

export default async function MonthlyReportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const filters: Record<string, string> = {};
  for (const key of ["month", "projectId", "peopleAge", "indicatorId", "department", "municipality", "startDate", "endDate", "community", "technician", "activityTypeId", "topic", "sexCatalogId", "ageGroup", "organization"]) {
    const value = params[key];
    if (typeof value === "string" && value) filters[key] = value;
  }
  return <MonthlyReportContent filters={filters} />;
}
