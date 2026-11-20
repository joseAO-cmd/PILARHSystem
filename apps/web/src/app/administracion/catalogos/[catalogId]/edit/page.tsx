import { CatalogsContent } from "@/components/registry/CatalogsContent";

export const metadata = { title: "Editar opción de registro" };

export default async function EditCatalogPage({ params }: { params: Promise<{ catalogId: string }> }) {
  const { catalogId } = await params;
  return <CatalogsContent editId={catalogId} />;
}
