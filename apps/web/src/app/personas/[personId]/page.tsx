import { PeopleContent } from "@/components/registry/PeopleContent";

type PersonPageProps = { params: Promise<{ personId: string }> };

export async function generateMetadata({ params }: PersonPageProps) {
  const { personId } = await params;
  return { title: `Persona · ${personId}` };
}

export default async function PersonDetailPage({ params }: PersonPageProps) {
  const { personId } = await params;
  return <PeopleContent mode="consult" detailId={personId} />;
}
