"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuthSession } from "@/components/layout/AuthSessionProvider";
import { RegistryHeader } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import { psdelApi, type EducationParticipant, type EducationSession, type PsdelEvidence, type PsdelGag, type PsdelPgag, type PsdelRetiredGroup } from "@/lib/psdel-api";

type PsdelUser = { id: string; email: string };

function usePsdelSession() {
  const router = useRouter();
  const pathname = usePathname();
  const session = useAuthSession();
  useEffect(() => {
    if (session.status === "anonymous") router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    if (session.status === "authenticated" && session.user.area !== "PSDEL") router.replace("/");
    if (session.status === "authenticated" && session.user.mustChangePassword) router.replace(`/cambiar-contrasena?next=${encodeURIComponent(pathname)}`);
  }, [pathname, router, session.status, session.user]);
  return session;
}

function AccessState({ status, area }: { status: string; area?: string }) {
  if (status !== "authenticated") return <Notice title="Validando acceso" announce>Espera mientras comprobamos tu sesión.</Notice>;
  if (area !== "PSDEL") return <Notice tone="error" title="Acceso no disponible">Este módulo requiere una cuenta PSDEL.</Notice>;
  return null;
}

function CsvExport({ dataset }: { dataset: string }) {
  const label = dataset.replace(/-/g, " ");
  return <ReportExportActions csvUrl={psdelApi.exportUrl(dataset)} fileBaseName={`psdel-${dataset}`} sheetName={label.slice(0, 31)} />;
}

export function PsdelGagsContent() {
  const { status, user } = usePsdelSession();
  const [gags, setGags] = useState<PsdelGag[]>([]);
  const [pgags, setPgags] = useState<PsdelPgag[]>([]);
  const [retired, setRetired] = useState<PsdelRetiredGroup[]>([]);
  const [assignable, setAssignable] = useState<PsdelUser[]>([]);
  const [selected, setSelected] = useState<PsdelGag | null>(null);
  const [reports, setReports] = useState<Array<Record<string, unknown>>>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (status !== "authenticated" || user?.area !== "PSDEL") return;
    setBusy(true);
    try {
      const [gagRows, pgagRows, retiredRows] = await Promise.all([psdelApi.gags(search), psdelApi.pgags(search), psdelApi.retired(search)]);
      setGags(gagRows.items); setPgags(pgagRows.items); setRetired(retiredRows.items); setError(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar los registros PSDEL."); }
    finally { setBusy(false); }
  }, [search, status, user]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (status === "authenticated" && user?.area === "PSDEL" && user.role === "administrador") void psdelApi.assignableUsers().then(setAssignable).catch(() => setAssignable([]));
  }, [status, user]);
  useEffect(() => {
    if (selected) void psdelApi.reports(selected.id).then(setReports).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "No se pudieron cargar los informes."));
    else setReports([]);
  }, [selected]);

  const gagColumns: DataTableColumn<PsdelGag>[] = useMemo(() => [
    { key: "name", header: "Nombre" }, { key: "municipality", header: "Municipio" }, { key: "community", header: "Comunidad" },
    { key: "womenCount", header: "Mujeres" }, { key: "weeklySavingsQuota", header: "Ahorro semanal (L)" },
    { id: "reports", key: "id", header: "Informes", render: (row) => row._count?.reports ?? 0 },
    { id: "actions", key: "id", header: "Acciones", render: (row) => <Button variant="secondary" onClick={() => setSelected(row)} aria-label={`Abrir informes de ${row.name}`}>Informes</Button> },
  ], []);
  const pgagColumns: DataTableColumn<PsdelPgag>[] = useMemo(() => [
    { key: "name", header: "PGAG" }, { key: "location", header: "Ubicación" }, { key: "monthlyContribution", header: "Contribución mensual (L)" },
    { key: "quarterlyIncome", header: "Ingreso trimestral aprox. (L)" }, { key: "investmentType", header: "Inversión" },
  ], []);
  const retiredColumns: DataTableColumn<PsdelRetiredGroup>[] = useMemo(() => [
    { key: "kind", header: "Tipo" }, { key: "name", header: "Nombre" }, { key: "municipality", header: "Municipio" },
    { key: "retiredAt", header: "Fecha de retiro" }, { key: "finalSavings", header: "Ahorro final (L)" }, { key: "reason", header: "Motivo" },
  ], []);

  async function create(event: FormEvent<HTMLFormElement>, kind: "gag" | "pgag" | "retired") {
    event.preventDefault(); setBusy(true); setError(null); setMessage(null);
    const data = new FormData(event.currentTarget);
    const values = Object.fromEntries(data.entries());
    for (const key of Object.keys(values)) if (values[key] === "") delete values[key];
    try {
      if (kind === "gag") await psdelApi.createGag(values);
      if (kind === "pgag") await psdelApi.createPgag(values);
      if (kind === "retired") await psdelApi.createRetired({ ...values, kind: values.kind || "GAG" });
      event.currentTarget.reset(); setMessage("El registro se guardó en PSDEL."); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar el registro."); }
    finally { setBusy(false); }
  }

  async function createReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return; setBusy(true); setError(null);
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form.entries());
    for (const key of Object.keys(values)) if (values[key] === "") delete values[key];
    try { await psdelApi.createReport(selected.id, values); setMessage("El informe trimestral se guardó."); setReports(await psdelApi.reports(selected.id)); event.currentTarget.reset(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar el informe trimestral."); }
    finally { setBusy(false); }
  }

  const gate = <AccessState status={status} area={user?.area} />;
  if (gate) return gate;
  return (
    <div className="psdel-content">
      <RegistryHeader eyebrow="Registro · PSDEL" title="GAG y PGAG" description="Administra grupos de ahorro, informes trimestrales, redes PGAG y grupos retirados del ámbito PSDEL." area="PSDEL" />
      {error ? <Notice tone="error" title="No se pudo completar la acción" announce>{error}</Notice> : null}
      {message ? <Notice tone="success" title="Cambios guardados" announce>{message}</Notice> : null}
      <section className="panel">
        <div className="registry-list-heading"><div><h2 className="panel-heading">Grupos de ahorro y gestión</h2><p className="panel-description">Registra GAG y consulta sus informes por trimestre.</p></div><CsvExport dataset="gags" /></div>
        <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void load(); }}>
          <FormField label="Buscar GAG" name="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre o municipio" />
          <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" variant="secondary" loading={busy}>Buscar</Button></div>
        </form>
        <DataTable caption="Grupos GAG de PSDEL" columns={gagColumns} rows={gags} rowKey={(row) => row.id} emptyMessage={busy ? "Cargando grupos…" : "Todavía no hay GAG registrados."} />
      </section>
      {selected ? <section className="panel">
        <div className="registry-list-heading"><div><h2 className="panel-heading">Informes trimestrales · {selected.name}</h2><p className="panel-description">El informe conserva las cantidades mensuales de ahorro, intereses, multas y préstamos.</p></div><Button variant="secondary" onClick={() => setSelected(null)}>Cerrar</Button></div>
        <form className="form-grid" onSubmit={(event) => void createReport(event)}>
          <label className="field"><span className="field-label">Año</span><input className="field-control" name="year" type="number" min="2000" max="2200" required defaultValue={new Date().getFullYear()} /></label>
          <label className="field"><span className="field-label">Trimestre</span><select className="field-control" name="quarter" defaultValue="Q1"><option value="Q1">I trimestre</option><option value="Q2">II trimestre</option><option value="Q3">III trimestre</option><option value="Q4">IV trimestre</option></select></label>
          <FormField label="Ahorro trimestral (L)" name="savingsQuarterTotal" type="number" min="0" step="0.01" />
          <FormField label="Ahorro acumulado (L)" name="savingsCumulative" type="number" min="0" step="0.01" />
          <FormField label="Interés trimestral (L)" name="interestQuarterTotal" type="number" min="0" step="0.01" />
          <FormField label="Multas trimestrales (L)" name="finesQuarterTotal" type="number" min="0" step="0.01" />
          <FormField label="Capital total (L)" name="totalCapital" type="number" min="0" step="0.01" />
          <FormField label="Préstamos trimestrales (L)" name="loansQuarterTotal" type="number" min="0" step="0.01" />
          <FormField label="Préstamos acumulados (L)" name="loansCumulative" type="number" min="0" step="0.01" />
          <label className="field"><span className="field-label">Observaciones</span><textarea className="field-control" name="observations" maxLength={4000} rows={3} /></label>
          <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" loading={busy}>Guardar informe</Button></div>
        </form>
        {reports.length ? <ul className="psdel-report-list">{reports.map((report) => <li key={String(report.id)}><strong>{String(report.year)} · {String(report.quarter)}</strong><span>Ahorro trimestral: L {String(report.savingsQuarterTotal ?? "—")} · Capital: L {String(report.totalCapital ?? "—")}</span></li>)}</ul> : <p className="registry-empty-state">Este GAG aún no tiene informes trimestrales.</p>}
        <PsdelEvidencePanel entityType="gag_group" entityId={selected.id} />
      </section> : null}
      <section className="panel">
        <div className="registry-list-heading"><div><h2 className="panel-heading">Redes PGAG</h2><p className="panel-description">Registra la red, aportes, inversión, gestión y coordinación.</p></div><CsvExport dataset="pgags" /></div>
        <form className="form-grid" onSubmit={(event) => void create(event, "pgag")}>
          <FormField label="Nombre de la PGAG" name="name" required maxLength={255} />
          <FormField label="Ubicación" name="location" maxLength={255} />
          <FormField label="Fecha de creación" name="createdOn" type="date" />
          <FormField label="Contribución mensual (L)" name="monthlyContribution" type="number" min="0" step="0.01" />
          <FormField label="Ingresos trimestrales aproximados (L)" name="quarterlyIncome" type="number" min="0" step="0.01" />
          <FormField label="Tipo de inversión" name="investmentType" maxLength={4000} />
          <FormField label="Plan de acción" name="actionPlanProgress" maxLength={4000} />
          <FormField label="Gestiones realizadas" name="managementActions" maxLength={4000} />
          <FormField label="Actores con quienes coordina" name="coordinatingActors" maxLength={4000} />
          <FormField label="Día de reunión" name="meetingDay" maxLength={40} />
          <FormField label="Hora de reunión" name="meetingTime" maxLength={80} />
          {user?.role === "administrador" ? <label className="field"><span className="field-label">Asignar a persona usuaria (opcional)</span><select className="field-control" name="assignedUserId" defaultValue=""><option value="">Sólo personal administrador</option>{assignable.map((item) => <option key={item.id} value={item.id}>{item.email}</option>)}</select></label> : null}
          <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" loading={busy}>Registrar PGAG</Button></div>
        </form>
        <DataTable caption="Redes PGAG de PSDEL" columns={pgagColumns} rows={pgags} rowKey={(row) => row.id} emptyMessage="Todavía no hay PGAG registrados." />
      </section>
      <section className="panel">
        <div className="registry-list-heading"><div><h2 className="panel-heading">Grupos retirados</h2><p className="panel-description">Conserva fechas, población y situación de cierre para mantener el historial.</p></div><CsvExport dataset="retired-groups" /></div>
        <form className="form-grid" onSubmit={(event) => void create(event, "retired")}>
          <label className="field"><span className="field-label">Tipo de grupo</span><select className="field-control" name="kind"><option value="GAG">GAG</option><option value="PGAG">PGAG</option></select></label>
          <FormField label="Nombre" name="name" required maxLength={255} />
          <FormField label="Municipio" name="municipality" required maxLength={150} />
          <FormField label="Comunidad" name="community" maxLength={200} />
          <FormField label="Fecha de inicio" name="startedAt" type="date" />
          <FormField label="Fecha de retiro" name="retiredAt" type="date" />
          <FormField label="Mujeres" name="womenCount" type="number" min="0" step="1" />
          <FormField label="Niñas" name="girlsCount" type="number" min="0" step="1" />
          <FormField label="Niños" name="boysCount" type="number" min="0" step="1" />
          <FormField label="Ahorro final (L)" name="finalSavings" type="number" min="0" step="0.01" />
          <FormField label="Préstamos al retiro (L)" name="finalLoans" type="number" min="0" step="0.01" />
          <FormField label="Motivo del retiro" name="reason" maxLength={4000} />
          <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" loading={busy}>Registrar retiro</Button></div>
        </form>
        <DataTable caption="Grupos retirados de PSDEL" columns={retiredColumns} rows={retired} rowKey={(row) => row.id} emptyMessage="Todavía no hay grupos retirados registrados." />
      </section>
    </div>
  );
}

export function PsdelJornadasContent() {
  const { status, user } = usePsdelSession();
  const [participants, setParticipants] = useState<EducationParticipant[]>([]);
  const [sessions, setSessions] = useState<EducationSession[]>([]);
  const [assignable, setAssignable] = useState<PsdelUser[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (status !== "authenticated" || user?.area !== "PSDEL") return;
    setBusy(true);
    try {
      const [people, events] = await Promise.all([psdelApi.participants(search), psdelApi.sessions(search)]);
      setParticipants(people.items); setSessions(events.items); setError(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar las jornadas."); }
    finally { setBusy(false); }
  }, [search, status, user]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (status === "authenticated" && user?.area === "PSDEL" && user.role === "administrador") void psdelApi.assignableUsers().then(setAssignable).catch(() => setAssignable([]));
  }, [status, user]);

  const participantColumns: DataTableColumn<EducationParticipant>[] = [
    { key: "fullName", header: "Nombre" }, { key: "gender", header: "Género" }, { key: "phone", header: "Celular" },
    { key: "location", header: "Lugar" }, { key: "economicActivity", header: "Actividad económica" },
  ];
  const sessionColumns: DataTableColumn<EducationSession>[] = [
    { key: "title", header: "Jornada" }, { key: "heldAt", header: "Fecha" }, { key: "municipality", header: "Municipio" },
    { key: "community", header: "Comunidad" }, { key: "technician", header: "Técnico de campo" },
    { id: "attendance", key: "id", header: "Participantes", render: (row) => row._count?.attendances ?? 0 },
  ];

  async function create(event: FormEvent<HTMLFormElement>, kind: "participant" | "session") {
    event.preventDefault(); setBusy(true); setError(null); setMessage(null);
    const form = new FormData(event.currentTarget); const values = Object.fromEntries(form.entries());
    for (const key of Object.keys(values)) if (values[key] === "") delete values[key];
    try {
      if (kind === "participant") await psdelApi.createParticipant(values);
      else await psdelApi.createSession(values);
      event.currentTarget.reset(); setMessage(kind === "participant" ? "La persona quedó disponible en el padrón de jornadas." : "La jornada se guardó."); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar el registro."); }
    finally { setBusy(false); }
  }

  async function registerAttendance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(null); setMessage(null);
    const form = new FormData(event.currentTarget); const sessionId = String(form.get("sessionId") ?? ""); const participantId = String(form.get("participantId") ?? "");
    try { await psdelApi.addAttendance(sessionId, participantId); setMessage("La participación quedó registrada en la jornada."); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo registrar la participación."); }
    finally { setBusy(false); }
  }

  const gate = <AccessState status={status} area={user?.area} />;
  if (gate) return gate;
  return (
    <div className="psdel-content">
      <RegistryHeader eyebrow="Registro · PSDEL" title="Jornadas y participantes" description="Mantén el padrón de participantes de educación financiera, registra jornadas y controla la asistencia." area="PSDEL" />
      {error ? <Notice tone="error" title="No se pudo completar la acción" announce>{error}</Notice> : null}
      {message ? <Notice tone="success" title="Cambios guardados" announce>{message}</Notice> : null}
      <section className="panel">
        <div className="registry-list-heading"><div><h2 className="panel-heading">Participantes</h2><p className="panel-description">El archivo fuente contiene nombre, género, celular, lugar y actividad económica.</p></div><CsvExport dataset="participants" /></div>
        <form className="form-grid" onSubmit={(event) => void create(event, "participant")}>
          <FormField label="Nombre completo" name="fullName" required maxLength={255} />
          <label className="field"><span className="field-label">Género</span><select className="field-control" name="gender" defaultValue=""><option value="">Sin especificar</option><option value="M">Mujer</option><option value="H">Hombre</option><option value="Otro">Otro</option></select></label>
          <FormField label="Celular" name="phone" maxLength={40} autoComplete="tel" />
          <FormField label="Lugar" name="location" maxLength={255} />
          <FormField label="Actividad económica" name="economicActivity" maxLength={255} />
          {user?.role === "administrador" ? <label className="field"><span className="field-label">Asignar a persona usuaria (opcional)</span><select className="field-control" name="assignedUserId" defaultValue=""><option value="">Sólo personal administrador</option>{assignable.map((item) => <option key={item.id} value={item.id}>{item.email}</option>)}</select></label> : null}
          <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" loading={busy}>Agregar persona</Button></div>
        </form>
        <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void load(); }}><FormField label="Buscar participante" name="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre o lugar" /><div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" variant="secondary" loading={busy}>Buscar</Button></div></form>
        <DataTable caption="Participantes de jornadas PSDEL" columns={participantColumns} rows={participants} rowKey={(row) => row.id} emptyMessage="Todavía no hay participantes registrados." />
      </section>
      <section className="panel">
        <div className="registry-list-heading"><div><h2 className="panel-heading">Jornadas</h2><p className="panel-description">La hoja de participantes no incluye fechas de sesiones; registra cada jornada cuando ocurra.</p></div><CsvExport dataset="sessions" /></div>
        <form className="form-grid" onSubmit={(event) => void create(event, "session")}>
          <FormField label="Nombre de la jornada" name="title" required maxLength={255} />
          <FormField label="Fecha" name="heldAt" type="date" />
          <FormField label="Municipio" name="municipality" maxLength={150} />
          <FormField label="Comunidad" name="community" maxLength={200} />
          <FormField label="Temas" name="topics" maxLength={4000} />
          <FormField label="Técnico de campo" name="technician" maxLength={255} />
          {user?.role === "administrador" ? <label className="field"><span className="field-label">Asignar a persona usuaria (opcional)</span><select className="field-control" name="assignedUserId" defaultValue=""><option value="">Sólo personal administrador</option>{assignable.map((item) => <option key={item.id} value={item.id}>{item.email}</option>)}</select></label> : null}
          <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" loading={busy}>Registrar jornada</Button></div>
        </form>
        <DataTable caption="Jornadas PSDEL" columns={sessionColumns} rows={sessions} rowKey={(row) => row.id} emptyMessage="Todavía no hay jornadas registradas." />
        {sessions.map((session) => <PsdelEvidencePanel key={session.id} entityType="education_session" entityId={session.id} title={`Evidencias · ${session.title}`} />)}
      </section>
      <section className="panel">
        <h2 className="panel-heading">Registrar participación</h2>
        <form className="form-grid" onSubmit={(event) => void registerAttendance(event)}>
          <label className="field"><span className="field-label">Jornada</span><select className="field-control" name="sessionId" required defaultValue=""><option value="" disabled>Selecciona una jornada</option>{sessions.map((session) => <option key={session.id} value={session.id}>{session.title}{session.heldAt ? ` · ${session.heldAt.slice(0, 10)}` : ""}</option>)}</select></label>
          <label className="field"><span className="field-label">Participante</span><select className="field-control" name="participantId" required defaultValue=""><option value="" disabled>Selecciona una persona</option>{participants.map((participant) => <option key={participant.id} value={participant.id}>{participant.fullName} · {participant.location ?? "Sin lugar"}</option>)}</select></label>
          <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" loading={busy} disabled={!sessions.length || !participants.length}>Registrar asistencia</Button></div>
        </form>
      </section>
    </div>
  );
}

function PsdelEvidencePanel({ entityType, entityId, title = "Evidencias" }: { entityType: "gag_group" | "education_session"; entityId: string; title?: string }) {
  const [items, setItems] = useState<PsdelEvidence[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => { void psdelApi.evidence(entityType, entityId).then(setItems).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "No se pudieron cargar las evidencias.")); }, [entityId, entityType, refresh]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(null);
    const form = new FormData(event.currentTarget); form.set("entityType", entityType); form.set("entityId", entityId);
    try { await psdelApi.addEvidence(form); event.currentTarget.reset(); setRefresh((value) => value + 1); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar la evidencia."); }
    finally { setBusy(false); }
  }

  return <section className="psdel-evidence">
    <h3 className="panel-heading">{title}</h3>
    {error ? <Notice tone="error" title="Evidencia no disponible" announce>{error}</Notice> : null}
    <form className="form-grid" onSubmit={(event) => void submit(event)}>
      <FormField label="Descripción" name="name" required maxLength={255} />
      <label className="field"><span className="field-label">Archivo (máximo 30 MB)</span><input className="field-control" name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.bmp,.tif,.tiff,.avif,.heic,.heif,.ico,.svg,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.txt,.csv,.md,.xml,.json,.rtf" /></label>
      <FormField label="Enlace HTTPS (si no adjuntas archivo)" name="externalUrl" type="url" maxLength={2048} />
      <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" loading={busy}>Adjuntar evidencia</Button></div>
    </form>
    {items.length ? <ul className="psdel-evidence-list">{items.map((item) => <li key={item.id}><div><strong>{item.name}</strong><span>{item.originalName ?? item.externalUrl ?? "Sin archivo adjunto"}</span></div>{item.hasFile ? <a className="button button-secondary" href={psdelApi.downloadEvidenceUrl(item.id)}>Descargar</a> : item.externalUrl ? <a className="button button-secondary" href={item.externalUrl} target="_blank" rel="noreferrer">Abrir enlace</a> : null}</li>)}</ul> : <p className="registry-empty-state">Todavía no hay evidencias.</p>}
  </section>;
}
