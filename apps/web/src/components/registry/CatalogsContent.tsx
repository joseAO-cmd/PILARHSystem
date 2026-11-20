"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { registryApi, type CatalogItem, type CatalogType } from "@/lib/registry-api";

const types: { value: CatalogType; label: string }[] = [
  { value: "activity_type", label: "Tipo de actividad" },
  { value: "sex", label: "Sexo" },
  { value: "modality", label: "Modalidad" },
  { value: "age_range", label: "Rango de edad" },
  { value: "evidence_type", label: "Tipo de evidencia" },
  { value: "evidence_status", label: "Estado de evidencia" },
];
type Form = { type: CatalogType; name: string; value: string; sortOrder: number };
const blank: Form = { type: "activity_type", name: "", value: "", sortOrder: 0 };

export function CatalogsContent({ editId }: { editId?: string } = {}) {
  const router = useRouter();
  const { status, user } = useRegistryAccess();
  const admin = user?.role === "administrador";
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [typeFilter, setTypeFilter] = useState<CatalogType | "all">("all");
  const [form, setForm] = useState<Form>(blank);
  const [editing, setEditing] = useState<CatalogItem | null>(null);
  const [pending, setPending] = useState<CatalogItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems(await registryApi.catalogs(typeFilter === "all" ? undefined : typeFilter)); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar los catálogos."); }
    finally { setLoading(false); }
  }, [typeFilter]);

  useEffect(() => { if (status === "authenticated" && !editId) void load(); }, [editId, load, status]);
  useEffect(() => {
    if (status !== "authenticated" || !editId || !admin) return;
    let active = true;
    setLoading(true);
    void registryApi.catalogs().then((catalogs) => {
      if (!active) return;
      const item = catalogs.find((catalog) => catalog.id === editId);
      if (!item) { setError("No se encontró la opción de catálogo."); return; }
      setEditing(item);
      setForm({ type: item.type, name: item.name, value: item.value ?? "", sortOrder: item.sortOrder });
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "No se pudo cargar la opción.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [admin, editId, status]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(null); setMessage(null);
    try {
      if (editing) {
        await registryApi.updateCatalog(editing.id, form);
        router.push("/administracion/catalogos");
        return;
      }
      await registryApi.createCatalog(form);
      setMessage(editing ? "Se actualizaron los datos de la opción." : "Se creó la opción de catálogo.");
      setEditing(null); setForm(blank); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar la opción."); }
    finally { setSaving(false); }
  }

  async function toggle(item: CatalogItem) {
    setPending(null); setSaving(true); setError(null); setMessage(null);
    try {
      await registryApi.setCatalogActive(item.id, !item.isActive);
      setMessage(item.isActive ? "La opción se desactivó y se conservó para el historial." : "La opción volvió a estar disponible.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cambiar el estado."); }
    finally { setSaving(false); }
  }

  const columns: DataTableColumn<CatalogItem>[] = [
    { key: "type", header: "Categoría", render: (item) => types.find((type) => type.value === item.type)?.label ?? item.type },
    { key: "name", header: "Opción" },
    { key: "value", header: "Valor" },
    { key: "sortOrder", header: "Orden" },
    { key: "isActive", header: "Estado", render: (item) => <span className="status-pill">{item.isActive ? "Activa" : "Inactiva"}</span> },
    { key: "id", header: "Acciones", render: (item) => admin ? <div className="registry-row-actions"><Link className="button button-secondary" href={`/administracion/catalogos/${encodeURIComponent(item.id)}/edit`}>Editar</Link><Button variant="secondary" onClick={() => setPending(item)}>{item.isActive ? "Desactivar" : "Activar"}</Button></div> : null },
  ];

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return (
    <div className="registry-workspace">
      <RegistryHeader eyebrow="Administración · catálogos" title={editId ? "Editar opción de registro" : "Opciones de registro"} description="Administra las opciones disponibles en formularios de tu ámbito. Desactivar una opción conserva los registros existentes." area={user.area} />
      {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
      {message ? <Notice tone="success" title="Catálogo actualizado" announce>{message}</Notice> : null}
      {editId && loading ? <p role="status">Cargando opción.</p> : null}
      {editId && !admin ? <Notice tone="error" title="Acceso restringido">La edición requiere permisos de administración.</Notice> : null}
      {admin && (!editId || editing) ? <section className="panel" aria-labelledby="catalog-form-title"><h2 id="catalog-form-title" className="panel-heading">{editing ? "Editar opción" : "Nueva opción"}</h2><form className="registry-form" onSubmit={save}><div className="registry-form-grid registry-form-grid-compact"><div className="field"><label htmlFor="catalog-type" className="field-label">Categoría</label><select id="catalog-type" className="field-control" value={form.type} disabled={Boolean(editing)} onChange={(event) => setForm({ ...form, type: event.target.value as CatalogType })}>{types.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select></div><FormField label="Nombre de la opción" name="catalog-name" maxLength={120} required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /><FormField label="Código o valor (opcional)" name="catalog-value" maxLength={120} value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} /><FormField label="Orden de presentación" name="catalog-order" type="number" min={0} max={10000} required value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: Number(event.target.value) })} /></div><div className="action-row"><Button type="submit" loading={saving}>{editing ? "Guardar cambios" : "Crear opción"}</Button>{editing ? <Link className="button button-secondary" href="/administracion/catalogos">Cancelar</Link> : null}</div></form></section> : null}
      {!editId ? <section className="panel" aria-labelledby="catalog-list-title"><div className="registry-list-heading"><div><h2 id="catalog-list-title" className="panel-heading">Catálogos de {user.area}</h2><p className="panel-description">Las opciones inactivas sólo son visibles para administración.</p></div><Button variant="secondary" onClick={() => void load()} loading={loading}>Actualizar</Button></div><div className="registry-filters"><div className="field"><label htmlFor="catalog-filter" className="field-label">Categoría</label><select id="catalog-filter" className="field-control" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as CatalogType | "all")}><option value="all">Todas</option>{types.map((type) => <option value={type.value} key={type.value}>{type.label}</option>)}</select></div></div><DataTable caption={`Catálogos de ${user.area}`} columns={columns} rows={items} rowKey={(item) => item.id} emptyMessage={loading ? "Cargando opciones…" : "No hay opciones en esta categoría. La administración puede crear la primera."} /></section> : null}
      <ConfirmationDialog open={pending !== null} title={pending?.isActive ? "Desactivar opción" : "Activar opción"} description={pending?.isActive ? `“${pending?.name ?? ""}” dejará de estar disponible para nuevos registros. Los datos existentes se conservarán.` : `“${pending?.name ?? ""}” volverá a estar disponible en los formularios.`} confirmLabel={pending?.isActive ? "Desactivar" : "Activar"} destructive={pending?.isActive} onConfirm={() => pending && void toggle(pending)} onCancel={() => setPending(null)} />
    </div>
  );
}
