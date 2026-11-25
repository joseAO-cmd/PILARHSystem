"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { useFormErrorDialog } from "@/components/ui/FormErrorDialog";
import { registryApi, type RegistryGroup } from "@/lib/registry-api";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "./RegistryAccess";

export function GroupPeopleImport({ initialGroupId }: { initialGroupId: string }) {
  const { status, user } = useRegistryAccess();
  const [groups, setGroups] = useState<Array<Pick<RegistryGroup, "id" | "name">>>([]);
  const [groupId, setGroupId] = useState(initialGroupId);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [imported, setImported] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { reportFormError, formErrorDialog } = useFormErrorDialog(setError);

  useEffect(() => {
    if (status !== "authenticated") return;
    let active = true;
    void registryApi.groupImportOptions().then((options) => {
      if (!active) return;
      setGroups(options);
      setGroupId(options.some((group) => group.id === initialGroupId) ? initialGroupId : "");
    }).catch(() => {
      if (active) setError("No se pudieron cargar los grupos autorizados.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [initialGroupId, status, user?.id]);

  async function importPeople(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!groupId || saving) return;
    const form = new FormData(event.currentTarget);
    const names = form.get("names");
    const documents = form.get("documents");
    if (!(names instanceof File) || !(documents instanceof File)) return;
    setSaving(true);
    setError(null);
    try {
      const result = await registryApi.importGroupPeople(groupId, names, documents);
      setImported(result.imported);
    } catch (cause) {
      reportFormError(cause, "No se pudieron importar las personas.");
    } finally {
      setSaving(false);
    }
  }

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Consultar · grupos" title="Añadir personas al grupo"
      description="Importa los nombres completos y los DNI de las personas nuevas." area={user.area} />
    {formErrorDialog}
    {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
    {imported !== null ? <section className="panel">
      <Notice tone="success" title="Importación completada" announce>
        {imported === 1 ? "Se añadió 1 persona al grupo." : `Se añadieron ${imported.toLocaleString("es-HN")} personas al grupo.`}
      </Notice>
      <div className="action-row">
        <Link className="button" href={`/grupos/${encodeURIComponent(groupId)}`}>Ver integrantes</Link>
        <Link className="button button-secondary" href="/grupos">Volver a grupos</Link>
      </div>
    </section> : <section className="panel">
      <form className="registry-form" onSubmit={importPeople}>
        <p className="panel-description" id="group-import-instructions">
          Usa una columna por archivo y coloca a las personas en el mismo orden. Puedes incluir los encabezados
          «Nombre completo» y «DNI». Guarda los DNI de 13 dígitos como texto para conservar los ceros iniciales.
          La importación admite hasta 5,000 personas y 2 MB por archivo.
        </p>
        <div className="registry-form-grid">
          <label className="field registry-form-wide">
            <span className="field-label">Grupo</span>
            <select className="field-control" value={groupId} onChange={(event) => setGroupId(event.target.value)} required disabled={loading || saving}>
              <option value="">{loading ? "Cargando grupos…" : groups.length ? "Selecciona un grupo" : "No hay grupos disponibles"}</option>
              {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select>
          </label>
          <label className="field registry-form-wide">
            <span className="field-label">Archivo de nombres completos</span>
            <input className="field-control" type="file" name="names" accept=".xlsx,.csv" required disabled={saving} aria-describedby="group-import-instructions" />
          </label>
          <label className="field registry-form-wide">
            <span className="field-label">Archivo de DNI</span>
            <input className="field-control" type="file" name="documents" accept=".xlsx,.csv" required disabled={saving} aria-describedby="group-import-instructions" />
          </label>
        </div>
        <div className="action-row">
          <Button type="submit" loading={saving} disabled={!groupId || loading}>Importar personas</Button>
          <Link className="button button-secondary" href="/grupos">Volver a grupos</Link>
        </div>
      </form>
    </section>}
  </div>;
}
