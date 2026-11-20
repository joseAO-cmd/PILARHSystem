import { ProjectsContent } from "@/components/registry/ProjectsContent";

export default async function EditProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <ProjectsContent mode="edit" detailId={projectId} />;
}
