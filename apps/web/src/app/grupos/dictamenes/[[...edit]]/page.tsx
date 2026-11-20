import { notFound } from "next/navigation";
import { GroupOpinionsContent } from "@/components/registry/GroupOpinionsContent";

export default async function GroupOpinionsPage({ params }: { params: Promise<{ edit?: string[] }> }) {
  const { edit } = await params;
  if (edit && (edit.length !== 2 || edit[1] !== "editar")) notFound();
  return <GroupOpinionsContent editId={edit?.[0]} />;
}
