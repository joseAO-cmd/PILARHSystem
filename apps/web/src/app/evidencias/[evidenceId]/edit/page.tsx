import { EvidencesContent } from "@/components/registry/EvidencesContent";

export const metadata = { title: "Editar evidencia" };

export default async function EditEvidencePage({ params }: { params: Promise<{ evidenceId: string }> }) {
  const { evidenceId } = await params;
  return <EvidencesContent mode="edit" editId={evidenceId} />;
}
