import { PeopleContent } from "@/components/registry/PeopleContent";

export const metadata = { title: "Editar persona" };

export default async function EditPersonPage({ params }: { params: Promise<{ personId: string }> }) {
  const { personId } = await params;
  return <PeopleContent mode="edit" detailId={personId} />;
}
