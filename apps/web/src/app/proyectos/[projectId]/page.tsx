import { ProjectsContent } from "@/components/registry/ProjectsContent";

type ProjectPageProps = { params: Promise<{ projectId: string }> };

export async function generateMetadata({ params }: ProjectPageProps) {
  const { projectId } = await params;
  return { title: `Proyecto · ${projectId}` };
}

export default async function ProjectDetailPage({ params }: ProjectPageProps) {
  const { projectId } = await params;
  return <ProjectsContent detailId={projectId} />;
}
