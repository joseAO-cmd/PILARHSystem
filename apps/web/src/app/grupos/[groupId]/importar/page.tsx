import { GroupPeopleImport } from "@/components/registry/GroupPeopleImport";

export const metadata = { title: "Añadir personas al grupo" };

export default async function GroupPeopleImportPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  return <GroupPeopleImport initialGroupId={groupId} />;
}
