"use client";

import { useCallback, useEffect, useState } from "react";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { RegistryAccessState, RegistryHeader, useRegistryAccess } from "@/components/registry/RegistryAccess";
import { registryApi, type RosterGroupOption, type RosterImportResult, type RosterMembership, type RosterPerson, type RosterPreview } from "@/lib/registry-api";
import { ApiRequestError } from "@/lib/auth-api";

const MAX_SIZE = 25 * 1024 * 1024;
const issueText: Record<string, string> = { missing_required_column: "Falta una columna obligatoria", wrong_column_count: "La fila tiene distinto número de columnas", missing_required_value: "Falta un campo obligatorio", duplicate_national_id_in_file: "Documento repetido en el archivo", invalid_reported_age: "Edad reportada inválida", membership_already_exists: "La persona ya tiene una membresía importada o manual", row_limit_exceeded: "Se superó el máximo de filas" };

export function RosterImportContent() {
  const { status, user } = useRegistryAccess(true);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<RosterPreview | null>(null);
  const [history, setHistory] = useState<RosterImportResult[]>([]);
  const [groups, setGroups] = useState<RosterGroupOption[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<RosterGroupOption | null>(null);
  const [memberships, setMemberships] = useState<RosterMembership[]>([]);
  const [peopleSearch, setPeopleSearch] = useState("");
  const [people, setPeople] = useState<RosterPerson[]>([]);
  const [selectedPerson, setSelectedPerson] = useState<RosterPerson | null>(null);
  const [memberName, setMemberName] = useState("");
  const [pendingRemoval, setPendingRemoval] = useState<RosterMembership | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { const [imports, rosterGroups] = await Promise.all([registryApi.rosterHistory(), registryApi.rosterGroups()]); setHistory(imports); setGroups(rosterGroups); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cargar el historial de importaciones."); }
  }, []);

  async function openGroup(group: RosterGroupOption) {
    setBusy(true); setError(null); setSelectedGroup(group); setSelectedPerson(null); setPeople([]);
    try { setMemberships(await registryApi.rosterMemberships(group.id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las membresías del grupo."); }
    finally { setBusy(false); }
  }

  async function searchRosterPeople() {
    if (peopleSearch.trim().length < 2) { setError("Escribe al menos dos caracteres para buscar una persona."); return; }
    setBusy(true); setError(null);
    try { setPeople(await registryApi.rosterPeople(peopleSearch.trim())); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo buscar personas."); }
    finally { setBusy(false); }
  }

  async function addManualMembership() {
    if (!selectedGroup || !selectedPerson) return;
    setBusy(true); setError(null);
    try {
      await registryApi.addManualRosterMembership(selectedGroup.id, { personId: selectedPerson.id, memberName: memberName.trim() || undefined });
      setMessage("La asociación manual se guardó."); setSelectedPerson(null); setMemberName(""); setPeople([]);
      setMemberships(await registryApi.rosterMemberships(selectedGroup.id));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar la asociación manual."); }
    finally { setBusy(false); }
  }

  async function removeManualMembership() {
    if (!selectedGroup || !pendingRemoval) return;
    setBusy(true); setError(null);
    try { await registryApi.deactivateManualRosterMembership(selectedGroup.id, pendingRemoval.id); setPendingRemoval(null); setMemberships(await registryApi.rosterMemberships(selectedGroup.id)); setMessage("La asociación manual se anuló y su historial se conservó."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo anular la asociación manual."); }
    finally { setBusy(false); }
  }
  useEffect(() => { if (status === "authenticated") void load(); }, [load, status]);

  async function validateFile(selected: File) {
    setError(null); setMessage(null); setPreview(null); setFile(null);
    if (selected.size > MAX_SIZE) { setDialogError("El archivo supera el máximo de 25 MB. Reduce el tamaño del CSV y vuelve a seleccionarlo."); return; }
    if (!selected.name.toLowerCase().endsWith(".csv")) { setDialogError("Selecciona un archivo .csv guardado con codificación UTF-8."); return; }
    setFile(selected); setBusy(true);
    try { setPreview(await registryApi.rosterPreview(selected)); }
    catch (cause) { setFile(null); setDialogError(cause instanceof ApiRequestError && cause.status === 413 || cause instanceof Error && /too large|file size|límite de tamaño/i.test(cause.message) ? "El CSV supera el máximo de 25 MB. Reduce el archivo y vuelve a seleccionarlo." : cause instanceof Error ? cause.message : "No se pudo validar el CSV. Revisa su formato y vuelve a intentarlo."); }
    finally { setBusy(false); }
  }

  async function confirmImport() {
    if (!file || !preview || preview.alreadyImported) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const result = await registryApi.rosterConfirm(file, preview.contentHash);
      setMessage(result.alreadyImported ? "Este mismo archivo ya se había importado; no se crearon filas duplicadas." : `Importación finalizada: ${result.importedRows} filas importadas y ${result.skippedRows} omitidas.`);
      setPreview(null); setFile(null); await load();
    } catch (cause) { setDialogError(cause instanceof ApiRequestError && cause.status === 413 || cause instanceof Error && /too large|file size|límite de tamaño/i.test(cause.message) ? "El CSV supera el máximo de 25 MB. Reduce el archivo y vuelve a seleccionarlo." : cause instanceof Error ? cause.message : "No se pudo confirmar la importación. El archivo no se aplicó."); }
    finally { setBusy(false); }
  }

  const columns: DataTableColumn<RosterImportResult>[] = [
    { key: "fileName", header: "Archivo" }, { key: "createdAt", header: "Fecha", render: (row) => new Date(row.createdAt).toLocaleString("es-HN") },
    { key: "totalRows", header: "Filas" }, { key: "importedRows", header: "Importadas" }, { key: "skippedRows", header: "Omitidas" },
  ];
  const groupColumns: DataTableColumn<RosterGroupOption>[] = [
    { key: "recordId", header: "Código" }, { key: "organizationType", header: "Organización" }, { key: "department", header: "Departamento" }, { key: "municipality", header: "Municipio" },
    { key: "_count", header: "Integrantes importados", render: (row) => row._count.memberships },
    { key: "id", header: "Membresías", render: (row) => <Button variant="secondary" onClick={() => void openGroup(row)}>Ver miembros</Button> },
  ];
  const memberColumns: DataTableColumn<RosterMembership>[] = [
    { key: "id", header: "Persona", render: (row) => `${row.person.firstNames} ${row.person.lastNames} · ${row.person.personCode}` },
    { key: "source", header: "Procedencia", render: (row) => row.source === "imported" ? `Importada · fila ${row.sourceRow}` : "Asociación manual" },
    { key: "source", header: "Acciones", render: (row) => row.source === "manual" ? <Button variant="secondary" onClick={() => setPendingRemoval(row)}>Anular</Button> : <span className="field-helper">Conservada de la importación</span> },
  ];
  if (status !== "authenticated" || !user) return <RegistryAccessState status={status} />;
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Administración · CADE" title="Importar padrón" description="Valida un CSV UTF-8, revisa el resumen y confirma. El mismo archivo puede reconocerse sin volver a crear relaciones." area={user.area} />
    {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
    {message ? <Notice tone="success" title="Importación procesada" announce>{message}</Notice> : null}
    <section className="panel"><h2 className="panel-heading">Selecciona el archivo</h2><p className="panel-description">Máximo 25 MB y 20,000 filas. Se requiere identificación nacional para reconocer personas sin ambigüedad. El archivo original no se conserva.</p><div className="action-row"><a className="button button-secondary" href={registryApi.rosterTemplateUrl}>Descargar plantilla CSV</a></div><label className="field mt-4"><span className="field-label">Archivo CSV UTF-8</span><input className="field-control" type="file" accept=".csv,text/csv" disabled={busy} onChange={(event) => { const selected = event.currentTarget.files?.[0]; if (selected) void validateFile(selected); event.currentTarget.value = ""; }} /></label><p className="field-helper">Columnas obligatorias: record_id, first_names, last_names, national_id. La plantilla incluye los campos opcionales admitidos.</p>{busy ? <p className="registry-empty-state" role="status">Validando o importando el archivo…</p> : null}</section>
    {preview ? <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Vista previa</h2><p className="panel-description">{preview.fileName} · {(preview.byteSize / (1024 * 1024)).toFixed(2)} MB</p></div><span className="status-pill">{preview.alreadyImported ? "Ya importado" : "Pendiente de confirmar"}</span></div><div className="architecture-grid"><article className="architecture-card"><h3>Filas válidas</h3><p>{preview.validRows}</p></article><article className="architecture-card"><h3>Filas con observaciones</h3><p>{preview.invalidRows}</p></article><article className="architecture-card"><h3>Total de filas</h3><p>{preview.totalRows}</p></article></div>{preview.alreadyImported ? <Notice title="Archivo ya procesado">Se importaron {preview.alreadyImported.importedRows} filas el {new Date(preview.alreadyImported.importedAt).toLocaleString("es-HN")}. No se repetirá la importación.</Notice> : null}{preview.errors.length ? <div className="panel-subsection"><h3 className="panel-heading">Observaciones de validación</h3><ul className="quality-issue-list">{preview.errors.map((issue, index) => <li key={`${issue.row}-${issue.code}-${index}`}><span>{issue.row > 0 ? `Fila ${issue.row}: ` : "Archivo: "}{issueText[issue.code] ?? issue.code}</span></li>)}</ul>{preview.invalidRows > preview.errors.length ? <p className="field-helper">Se muestran hasta 200 observaciones.</p> : null}</div> : <Notice tone="success" title="Validación completa">Todas las filas cumplen las reglas iniciales de formato.</Notice>}<div className="action-row"><Button onClick={() => void confirmImport()} loading={busy} disabled={Boolean(preview.alreadyImported) || preview.validRows === 0}>Importar {preview.validRows} filas válidas</Button><Button variant="secondary" onClick={() => { setFile(null); setPreview(null); }}>Cancelar</Button></div></section> : null}
    <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Importaciones anteriores</h2><p className="panel-description">Se conserva el nombre, huella del archivo, fecha y resumen; no el contenido del archivo.</p></div><Button variant="secondary" onClick={() => void load()}>Actualizar</Button></div><DataTable caption="Historial de importaciones del padrón" columns={columns} rows={history} rowKey={(item) => item.id ?? item.contentHash ?? item.createdAt} emptyMessage="Todavía no hay importaciones." /></section>
    <section className="panel"><h2 className="panel-heading">Grupos del padrón CADE</h2><p className="panel-description">Consulta integrantes importados y administra por separado las asociaciones manuales. Las bajas manuales conservan el historial.</p><DataTable caption="Grupos importados del padrón CADE" columns={groupColumns} rows={groups} rowKey={(group) => group.id} emptyMessage="Aún no hay grupos en el padrón." /></section>
    {selectedGroup ? <section className="panel"><div className="registry-list-heading"><div><h2 className="panel-heading">Miembros · {selectedGroup.recordId}</h2><p className="panel-description">{selectedGroup.department ?? "Sin departamento"} · {selectedGroup.municipality ?? "Sin municipio"}</p></div><Button variant="secondary" onClick={() => setSelectedGroup(null)}>Cerrar detalle</Button></div><div className="form-grid"><label className="field"><span className="field-label">Buscar persona activa de CADE</span><input className="field-control" value={peopleSearch} onChange={(event) => setPeopleSearch(event.currentTarget.value)} placeholder="Nombre o código" /></label><div className="field field-actions"><span className="field-label">&nbsp;</span><Button variant="secondary" loading={busy} onClick={() => void searchRosterPeople()}>Buscar</Button></div></div>{people.length ? <ul className="quality-issue-list">{people.map((person) => <li key={person.id}><span>{person.firstNames} {person.lastNames} · {person.personCode}</span><Button variant="secondary" onClick={() => setSelectedPerson(person)}>Seleccionar</Button></li>)}</ul> : null}{selectedPerson ? <div className="form-grid"><p className="field-helper">Seleccionada: {selectedPerson.firstNames} {selectedPerson.lastNames} · {selectedPerson.personCode}</p><label className="field"><span className="field-label">Nombre en el grupo (opcional)</span><input className="field-control" value={memberName} onChange={(event) => setMemberName(event.currentTarget.value)} maxLength={255} /></label><div className="field field-actions"><span className="field-label">&nbsp;</span><Button loading={busy} onClick={() => void addManualMembership()}>Agregar asociación manual</Button></div></div> : null}<DataTable caption={`Membresías de ${selectedGroup.recordId}`} columns={memberColumns} rows={memberships} rowKey={(member) => `${member.source}-${member.id}`} emptyMessage="Este grupo todavía no tiene integrantes." /></section> : null}
    <ConfirmationDialog open={dialogError !== null} title="No se pudo procesar el archivo" description={dialogError ?? ""} confirmLabel="Entendido" cancelLabel="Cerrar" onConfirm={() => setDialogError(null)} onCancel={() => setDialogError(null)} />
    <ConfirmationDialog open={pendingRemoval !== null} title="Anular asociación manual" description="La asociación dejará de aparecer entre los miembros activos, pero se conservará su historial." confirmLabel="Anular asociación" cancelLabel="Cancelar" destructive onConfirm={() => void removeManualMembership()} onCancel={() => setPendingRemoval(null)} />
  </div>;
}
