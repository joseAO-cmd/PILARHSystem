import { QualityContent } from "@/components/registry/QualityContent";

export const metadata = { title: "Calidad de registros" };
export default async function QualityPage({ searchParams }: { searchParams: Promise<{ activityId?: string }> }) {
  const { activityId } = await searchParams;
  return <QualityContent initialActivityId={activityId} />;
}
