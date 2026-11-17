import { GroupsContent } from "@/components/registry/GroupsContent";

type GroupPageProps = { params: Promise<{ groupId: string }> };

export async function generateMetadata({ params }: GroupPageProps) {
  const { groupId } = await params;
  return { title: `Grupo · ${groupId}` };
}

export default async function GroupDetailPage({ params }: GroupPageProps) {
  const { groupId } = await params;
  return <GroupsContent mode="consult" detailId={groupId} />;
}
