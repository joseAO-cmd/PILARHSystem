import { notFound } from "next/navigation";
import { GroupParticipationsContent } from "@/components/registry/GroupParticipationsContent";

export const metadata = { title: "Participaciones de grupos" };

export default async function GroupParticipationsPage({ params, searchParams }: {
  params: Promise<{ detail?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { detail = [] } = await params;
  const [dictionary, members, memberGroup, activities, activityId] = detail;
  if (![0, 2, 3, 5].includes(detail.length) || (dictionary && members !== "miembros") || (activityId && activities !== "actividades")) notFound();
  const values = await searchParams;
  const initial: Record<string, string> = {};
  for (const key of ["projectId", "startDate", "endDate", "technician", "groupDepartment", "opinion", "count"]) {
    const value = values[key];
    if (typeof value === "string" && value) initial[key] = value;
  }
  return <GroupParticipationsContent dictionary={dictionary} memberGroup={memberGroup} activityId={activityId} initial={initial} />;
}
