import { ObservationsContent } from "@/components/registry/ObservationsContent";

export default async function ParticipantObservationsPage({ params, searchParams }: {
  params: Promise<{ activityId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { activityId } = await params;
  const query = await searchParams;
  const filters = Object.fromEntries(Object.entries(query).filter(([key, value]) =>
    ["observationText", "registrationDate", "technician"].includes(key) && typeof value === "string"
  )) as Record<string, string>;
  return <ObservationsContent detailId={activityId} initialFilters={filters} />;
}
