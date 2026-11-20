import { IndicatorsContent } from "@/components/registry/IndicatorsContent";

export default async function EditIndicatorPage({ params }: { params: Promise<{ indicatorId: string }> }) {
  const { indicatorId } = await params;
  return <IndicatorsContent mode="edit" editId={indicatorId} />;
}
