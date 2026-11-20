"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "./RegistryAccess";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { DataTable } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { registryApi, type GroupOpinion, type RegistryGroup } from "@/lib/registry-api";

export function GroupOpinionsContent({ editId }: { editId?: string }) {
  const { status, user } = useRegistryAccess();
  const router = useRouter();
  const [opinions, setOpinions] = useState<GroupOpinion[]>([]);
  const [groups, setGroups] = useState<RegistryGroup[]>([]);
  const [name, setName] = useState("");
  const [department, setDepartment] = useState("");
  const [pending, setPending] = useState<GroupOpinion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const admin = user?.role === "administrador";

  useEffect(() => {
    if (status !== "authenticated" || !admin) return;
    let active = true;
    async function load() {
      const rows = await registryApi.groupOpinions();
      if (!active) return;
      setOpinions(rows);
      if (editId) {
        const opinion = rows.find((item) => item.id === editId);
        if (!opinion) throw new Error("No se encontró el dictamen.");
        setName(opinion.name);
        setDepartment(opinion.department ?? "");
        return;
      }
      const first = await registryApi.groups("", "all", 1);
      const members = [...first.items];
      for (let page = 2; active && page <= Math.ceil(first.total / first.pageSize); page++) {
        members.push(...(await registryApi.groups("", "all", page)).items);
      }
      if (active) setGroups(members);
    }
    void load().catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "No se pudieron cargar los dictámenes."); });
    return () => { active = false; };
  }, [admin, editId, status]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editId) return;
    setBusy(true); setError("");
    try {
      await registryApi.updateGroupOpinion(editId, { name, department });
      router.push("/grupos/dictamenes");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar el dictamen."); }
    finally { setBusy(false); }
  }

  async function remove(opinion: GroupOpinion) {
    setPending(null); setBusy(true); setError("");
    try {
      await registryApi.removeGroupOpinion(opinion.id);
      setOpinions((current) => current.filter((item) => item.id !== opinion.id));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo eliminar el dictamen."); }
    finally { setBusy(false); }
  }

  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  if (!admin) return <Notice tone="error" title="Acceso restringido">Se requieren permisos de administración.</Notice>;

  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Consultar · Grupos" title={editId ? "Editar grupo por dictamen" : "Grupos por dictamen"} description="" area={user.area} />
    <div className="action-row"><Link className="button button-secondary" href={editId ? "/grupos/dictamenes" : "/grupos"}>Volver</Link></div>
    {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
    {editId ? opinions.some((item) => item.id === editId) ? <section className="panel">
      <form className="registry-form" onSubmit={save}>
        <FormField label="Grupo por dictamen" name="opinion-name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={255} />
        <FormField label="Departamento" name="opinion-department" value={department} onChange={(event) => setDepartment(event.target.value)} maxLength={120} />
        <div className="action-row"><Button type="submit" loading={busy}>Guardar cambios</Button></div>
      </form>
    </section> : null : <section className="panel">
      <DataTable caption="Grupos por dictamen" rows={opinions} rowKey={(item) => item.id} emptyMessage="No hay dictámenes registrados." columns={[
        { key: "name", header: "Grupo por dictamen" },
        { key: "groups", header: "Grupos miembros y proyectos", render: (item) => {
          const members = groups.filter((group) => group.opinionId === item.id);
          return members.length ? <ul>{members.map((member) => <li key={member.id}><Link href={`/grupos/${member.id}`}>{member.name}</Link> · {member.project?.name ?? "Sin proyecto"}</li>)}</ul> : "Sin grupos registrados";
        } },
        { key: "actions", header: "Acciones", render: (item) => <div className="registry-row-actions">
          <Link className="button button-secondary" href={`/grupos/dictamenes/${item.id}/editar`}>Editar</Link>
          <Button variant="secondary" disabled={busy} onClick={() => setPending(item)}>Eliminar</Button>
        </div> },
      ]} />
    </section>}
    <ConfirmationDialog open={Boolean(pending)} title="Eliminar dictamen" description="Los grupos miembros se conservarán y quedarán sin este dictamen." confirmLabel="Eliminar" destructive onCancel={() => setPending(null)} onConfirm={() => { if (pending) void remove(pending); }} />
  </div>;
}
