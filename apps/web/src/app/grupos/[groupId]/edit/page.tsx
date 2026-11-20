import { GroupsContent } from "@/components/registry/GroupsContent";

export const metadata = { title: "Editar grupo" };

export default async function EditGroupPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  return <GroupsContent mode="edit" detailId={groupId} />;
}
