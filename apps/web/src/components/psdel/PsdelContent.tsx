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

function CsvExport({ dataset, filters }: { dataset: string; filters?: { year?: string; quarter?: string } }) {
  const label = dataset.replace(/-/g, " ");
  return <ReportExportActions csvUrl={psdelApi.exportUrl(dataset, filters)} fileBaseName={`psdel-${dataset}`} sheetName={label.slice(0, 31)} />;
}

function representativePair(value: unknown): [string, string] {
  if (!Array.isArray(value)) return ["", ""];
  const name = value[0];
  const phone = value[1];
  return [typeof name === "string" ? name : name && typeof name === "object" && "name" in name && typeof name.name === "string" ? name.name : "", typeof phone === "string" ? phone : name && typeof name === "object" && "phone" in name && typeof name.phone === "string" ? name.phone : ""];
}

export function PsdelGagsContent() {
  const { status, user } = usePsdelSession();
  const [gags, setGags] = useState<PsdelGag[]>([]);
  const [pgags, setPgags] = useState<PsdelPgag[]>([]);
  const [retired, setRetired] = useState<PsdelRetiredGroup[]>([]);
  const [assignable, setAssignable] = useState<PsdelUser[]>([]);
  const [selected, setSelected] = useState<PsdelGag | null>(null);
  const [selectedPgag, setSelectedPgag] = useState<PsdelPgag | null>(null);
  const [editingGag, setEditingGag] = useState<PsdelGag | null>(null);
  const [editingPgag, setEditingPgag] = useState<PsdelPgag | null>(null);
  const [editingRetired, setEditingRetired] = useState<PsdelRetiredGroup | null>(null);
  const [reports, setReports] = useState<Array<Record<string, unknown>>>([]);
  const [reportQuarter, setReportQuarter] = useState("Q1");
  const [reportYearFilter, setReportYearFilter] = useState("");
  const [reportQuarterFilter, setReportQuarterFilter] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pgagRepName, pgagRepPhone] = representativePair(editingPgag?.representatives);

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
    if (selected) void psdelApi.reports(selected.id, { year: reportYearFilter, quarter: reportQuarterFilter }).then(setReports).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "No se pudieron cargar los informes."));
    else setReports([]);
  }, [selected, reportYearFilter, reportQuarterFilter]);

  const gagColumns: DataTableColumn<PsdelGag>[] = useMemo(() => [
    { key: "name", header: "Nombre" }, { key: "municipality", header: "Municipio" }, { key: "community", header: "Comunidad" },
    { key: "womenCount", header: "Mujeres" }, { key: "weeklySavingsQuota", header: "Ahorro semanal (L)" },
    { id: "reports", key: "id", header: "Informes", render: (row) => row._count?.reports ?? 0 },
    { id: "actions", key: "id", header: "Acciones", render: (row) => <div className="registry-row-actions"><Button variant="secondary" onClick={() => setSelected(row)} aria-label={`Abrir informes de ${row.name}`}>Informes</Button><Button variant="secondary" onClick={() => setEditingGag(row)} aria-label={`Editar ${row.name}`}>Editar</Button></div> },
  ], []);
  const pgagColumns: DataTableColumn<PsdelPgag>[] = useMemo(() => [
    { key: "name", header: "PGAG" }, { key: "location", header: "Ubicación" }, { key: "monthlyContribution", header: "Contribución mensual (L)" },
    { key: "quarterlyIncome", header: "Ingreso trimestral aprox. (L)" }, { key: "investmentType", header: "Inversión" },
    { id: "actions", key: "id", header: "Acciones", render: (row) => <div className="registry-row-actions"><Button variant="secondary" onClick={() => setSelectedPgag(row)} aria-label={`Abrir integrantes de ${row.name}`}>Detalle e integrantes</Button><Button variant="secondary" onClick={() => setEditingPgag(row)} aria-label={`Editar ${row.name}`}>Editar</Button></div> },
  ], []);
  const retiredColumns: DataTableColumn<PsdelRetiredGroup>[] = useMemo(() => [
    { key: "kind", header: "Tipo" }, { key: "name", header: "Nombre" }, { key: "municipality", header: "Municipio" },
    { key: "retiredAt", header: "Fecha de retiro" }, { key: "finalSavings", header: "Ahorro final (L)" }, { key: "reason", header: "Motivo" },
    { id: "actions", key: "id", header: "Acciones", render: (row) => <Button variant="secondary" onClick={() => setEditingRetired(row)} aria-label={`Editar ${row.name}`}>Editar</Button> },
  ], []);

  async function create(event: FormEvent<HTMLFormElement>, kind: "gag" | "pgag" | "retired") {
    event.preventDefault(); setBusy(true); setError(null); setMessage(null);
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    const values = Object.fromEntries(data.entries()) as Record<string, FormDataEntryValue>;
    for (const key of Object.keys(values)) if (values[key] === "") delete values[key];
    try {
      if (kind === "gag") {
        const representatives = [1, 2].map((index) => ({ name: String(values[`representative${index}`] ?? "").trim(), phone: String(values[`representativePhone${index}`] ?? "").trim() })).filter((item) => item.name || item.phone);
        for (const index of [1, 2]) { delete values[`representative${index}`]; delete values[`representativePhone${index}`]; }
        if (editingGag) await psdelApi.updateGag(editingGag.id, { ...values, representatives });
        else await psdelApi.createGag({ ...values, representatives });
      }
      if (kind === "pgag") {
        const representatives = [{ name: String(values.representatives ?? "").trim(), phone: String(values.representativePhone ?? "").trim() }].filter((item) => item.name || item.phone);
        delete values.representatives; delete values.representativePhone;
        const rubricScores = Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith("rubric_")).map(([key, value]) => [key.slice(7), value]));
        for (const key of Object.keys(values)) if (key.startsWith("rubric_")) delete values[key];
        if (editingPgag) await psdelApi.updatePgag(editingPgag.id, { ...values, representatives, rubricScores });
        else await psdelApi.createPgag({ ...values, representatives, rubricScores });
      }
      if (kind === "retired") {
        if (editingRetired) await psdelApi.updateRetired(editingRetired.id, { ...values, kind: values.kind || "GAG" });
        else await psdelApi.createRetired({ ...values, kind: values.kind || "GAG" });
      }
      formElement.reset();
      setMessage(editingGag || editingPgag || editingRetired ? "Los cambios se guardaron en PSDEL." : "El registro se guardó en PSDEL.");
      setEditingGag(null); setEditingPgag(null); setEditingRetired(null);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar el registro."); }
    finally { setBusy(false); }
  }

  async function createReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return; setBusy(true); setError(null);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const values = Object.fromEntries(form.entries()) as Record<string, FormDataEntryValue>;
    for (const key of Object.keys(values)) if (values[key] === "") delete values[key];
    const rubricScores = Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith("rubric_")).map(([key, value]) => [key.slice(7), value]));
    const months = [1, 2, 3].map((month) => {
      const valuesByType = Object.fromEntries(["savings", "interest", "fines", "loans"].flatMap((type) => {
        const value = values[`month${month}_${type}`];
        return value === "" || value === undefined ? [] : [[type, Number(value)]];
      }));
      return { month, ...valuesByType };
    }).filter((month) => Object.keys(month).length > 1);
    for (const key of Object.keys(values)) if (key.startsWith("rubric_") || key.startsWith("month")) delete values[key];
    try { await psdelApi.createReport(selected.id, { ...values, rubricScores, months }); setMessage("El informe trimestral se guardó."); setReports(await psdelApi.reports(selected.id)); formElement.reset(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar el informe trimestral."); }
    finally { setBusy(false); }
  }

  async function addPgagMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedPgag) return; setBusy(true); setError(null); setMessage(null);
    const formElement = event.currentTarget;
    const form = new FormData(formElement); const values = Object.fromEntries(form.entries());
    for (const key of Object.keys(values)) if (values[key] === "") delete values[key];
    try {
      await psdelApi.addPgagMembership(selectedPgag.id, values);
      const refreshed = await psdelApi.pgags(search);
      setPgags(refreshed.items); setSelectedPgag(refreshed.items.find((item) => item.id === selectedPgag.id) ?? selectedPgag);
      formElement.reset(); setMessage("Se guardó la asociación del GAG a la PGAG.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar la asociación."); }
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
        <div className="registry-list-heading"><div><h2 className="panel-heading">Grupos de ahorro y gestión</h2><p className="panel-description">Registra GAG y consulta sus informes por trimestre.</p></div><div className="action-row"><CsvExport dataset="gags" /><CsvExport dataset="gag-reports" /></div></div>
        <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void load(); }}>
          <FormField label="Buscar GAG" name="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre o municipio" />
          <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" variant="secondary" loading={busy}>Buscar</Button></div>
        </form>
        <DataTable caption="Grupos GAG de PSDEL" columns={gagColumns} rows={gags} rowKey={(row) => row.id} emptyMessage={busy ? "Cargando grupos…" : "Todavía no hay GAG registrados."} />
      </section>
      <section className="panel">
        <h2 className="panel-heading">{editingGag ? `Editar ${editingGag.name}` : "Registrar GAG"}</h2>
        <p className="panel-description">Incluye la información básica de organización y sus representantes.</p>
        <form key={editingGag?.id ?? "new-gag"} className="form-grid" onSubmit={(event) => void create(event, "gag")}>
          <FormField label="Nombre del GAG" name="name" required maxLength={255} defaultValue={editingGag?.name ?? ""} />
          <FormField label="Municipio" name="municipality" required maxLength={150} defaultValue={editingGag?.municipality ?? ""} />
          <FormField label="Comunidad, barrio o caserío" name="community" maxLength={1000} defaultValue={editingGag?.community ?? ""} />
          <FormField label="Día de reunión" name="meetingDay" maxLength={40} defaultValue={editingGag?.meetingDay ?? ""} />
          <FormField label="Hora de reunión" name="meetingTime" maxLength={80} defaultValue={editingGag?.meetingTime ?? ""} />
          <FormField label="Fecha de inicio" name="startedAt" type="date" defaultValue={editingGag?.startedAt?.slice(0, 10) ?? ""} />
          <FormField label="Tiempo de vida del grupo" name="lifeYears" maxLength={120} defaultValue={editingGag?.lifeYears ?? ""} />
          <FormField label="Mujeres" name="womenCount" type="number" min="0" step="1" defaultValue={editingGag?.womenCount ?? ""} />
          <FormField label="Niñas" name="girlsCount" type="number" min="0" step="1" defaultValue={editingGag?.girlsCount ?? ""} />
          <FormField label="Niños" name="boysCount" type="number" min="0" step="1" defaultValue={editingGag?.boysCount ?? ""} />
          <FormField label="Cuota de ahorro semanal (L)" name="weeklySavingsQuota" type="number" min="0" step="0.01" defaultValue={editingGag?.weeklySavingsQuota ?? ""} />
          <FormField label="Representante 1" name="representative1" maxLength={255} defaultValue={editingGag?.representatives?.[0]?.name ?? ""} />
          <FormField label="Teléfono representante 1" name="representativePhone1" type="tel" maxLength={40} defaultValue={editingGag?.representatives?.[0]?.phone ?? ""} />
          <FormField label="Representante 2" name="representative2" maxLength={255} defaultValue={editingGag?.representatives?.[1]?.name ?? ""} />
          <FormField label="Teléfono representante 2" name="representativePhone2" type="tel" maxLength={40} defaultValue={editingGag?.representatives?.[1]?.phone ?? ""} />
          <FormField label="Voluntaria" name="volunteer" maxLength={255} defaultValue={editingGag?.volunteer ?? ""} />
          {user?.role === "administrador" ? <label className="field"><span className="field-label">Asignar a persona usuaria (opcional)</span><select className="field-control" name="assignedUserId" defaultValue={editingGag?.assignedUserId ?? ""}><option value="">Sólo personal administrador</option>{assignable.map((item) => <option key={item.id} value={item.id}>{item.email}</option>)}</select></label> : null}
          <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" loading={busy}>{editingGag ? "Guardar cambios" : "Registrar GAG"}</Button>{editingGag ? <Button type="button" variant="secondary" onClick={() => setEditingGag(null)}>Cancelar</Button> : null}</div>
        </form>
      </section>
      {selected ? <section className="panel">
        <div className="registry-list-heading"><div><h2 className="panel-heading">Informes trimestrales · {selected.name}</h2><p className="panel-description">El informe conserva las cantidades mensuales de ahorro, intereses, multas y préstamos.</p></div><div className="action-row"><CsvExport dataset="gag-reports" filters={{ year: reportYearFilter, quarter: reportQuarterFilter }} /><Button variant="secondary" onClick={() => setSelected(null)}>Cerrar</Button></div></div>
        <dl className="report-detail-list"><dt>Ubicación</dt><dd>{selected.municipality}{selected.community ? ` · ${selected.community}` : ""}</dd><dt>Tiempo de vida</dt><dd>{selected.lifeYears ?? "—"}</dd><dt>Reunión</dt><dd>{[selected.meetingDay, selected.meetingTime].filter(Boolean).join(" · ") || "—"}</dd><dt>Socias y niñez</dt><dd>{selected.womenCount ?? "—"} mujeres · {selected.girlsCount ?? "—"} niñas · {selected.boysCount ?? "—"} niños</dd><dt>Cuota semanal</dt><dd>{selected.weeklySavingsQuota ?? "—"}</dd><dt>Representantes</dt><dd>{selected.representatives?.map((person) => [person.name, person.phone].filter(Boolean).join(" · ")).filter(Boolean).join("; ") || "—"}</dd><dt>Voluntaria</dt><dd>{selected.volunteer ?? "—"}</dd></dl>
        <form className="form-grid" onSubmit={(event) => void createReport(event)}>
          <label className="field"><span className="field-label">Año</span><input className="field-control" name="year" type="number" min="2000" max="2200" required defaultValue={new Date().getFullYear()} /></label>
          <label className="field"><span className="field-label">Trimestre</span><select className="field-control" name="quarter" value={reportQuarter} onChange={(event) => setReportQuarter(event.target.value)}><option value="Q1">I trimestre</option><option value="Q2">II trimestre</option><option value="Q3">III trimestre</option><option value="Q4">IV trimestre</option></select></label>
          <FormField label="Ahorro trimestral (L)" name="savingsQuarterTotal" type="number" min="0" step="0.01" />
          <FormField label="Ahorro acumulado (L)" name="savingsCumulative" type="number" min="0" step="0.01" />
          <FormField label="Saldo de ahorro anterior (L)" name="previousSavingsBalance" type="number" min="0" step="0.01" />
          <FormField label="Intereses anteriores (L)" name="previousInterestBalance" type="number" min="0" step="0.01" />
          <FormField label="Interés trimestral (L)" name="interestQuarterTotal" type="number" min="0" step="0.01" />
          <FormField label="Intereses acumulados (L)" name="interestCumulative" type="number" min="0" step="0.01" />
          <FormField label="Saldo de multas anterior (L)" name="previousFinesBalance" type="number" min="0" step="0.01" />
          <FormField label="Multas trimestrales (L)" name="finesQuarterTotal" type="number" min="0" step="0.01" />
          <FormField label="Multas acumuladas (L)" name="finesCumulative" type="number" min="0" step="0.01" />
          <FormField label="Capital total (L)" name="totalCapital" type="number" min="0" step="0.01" />
          <FormField label="Préstamos anteriores (L)" name="previousLoansBalance" type="number" min="0" step="0.01" />
          <FormField label="Préstamos trimestrales (L)" name="loansQuarterTotal" type="number" min="0" step="0.01" />
          <FormField label="Préstamos acumulados (L)" name="loansCumulative" type="number" min="0" step="0.01" />
          <FormField label="Ratio del grupo" name="groupRatio" type="number" min="0" step="0.0001" />
          <FormField label="Promedio de asistencia" name="averageAttendance" type="number" min="0" step="0.01" />
          <div className="panel-subsection"><h3 className="panel-heading">Montos mensuales del trimestre</h3><div className="form-grid">{[1, 2, 3].map((month, index) => <fieldset className="psdel-month-fields" key={month}><legend>{(["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"] as const)[(Number(reportQuarter.slice(1)) - 1) * 3 + index]}</legend><FormField label="Ahorro (L)" name={`month${month}_savings`} type="number" min="0" step="0.01" /><FormField label="Intereses (L)" name={`month${month}_interest`} type="number" min="0" step="0.01" /><FormField label="Multas (L)" name={`month${month}_fines`} type="number" min="0" step="0.01" /><FormField label="Préstamos (L)" name={`month${month}_loans`} type="number" min="0" step="0.01" /></fieldset>)}</div></div>
          <div className="panel-subsection"><h3 className="panel-heading">Evaluación del GAG</h3><div className="form-grid">{[["weeklyMeeting", "¿El GAG se reúne semanalmente?"], ["womenTakeTurnsFacilitating", "¿Todas las socias han moderado?"], ["womenSaveEqually", "¿Todas las socias ahorran por igual?"], ["loansRepaidOnTime", "¿Devuelven los préstamos a tiempo?"], ["businessesSupportedByLoans", "Socias con negocios financiados por préstamos"], ["booksUpToDate", "¿Llevan los libros actualizados?"], ["regulationsFollowed", "¿Tienen reglamento y lo cumplen?"], ["womenAchievingGoals", "Socias que alcanzaron objetivos individuales"], ["selfEvaluationCompleted", "¿Realizaron autoevaluación?"], ["actionPlanExecuted", "¿Elaboran y ejecutan un plan de acción?"], ["partOfPgag", "¿El GAG forma parte de una PGAG?"]].map(([name, label]) => <FormField key={name} label={label} name={`rubric_${name}`} maxLength={255} />)}</div></div>
          <FormField label="Frecuencia de revisión del reglamento" name="regulationReviewFrequency" maxLength={150} />
          <FormField label="Temas o módulos de formación" name="trainingTopics" maxLength={4000} />
          <FormField label="Persona proveedora de formación" name="trainingProvider" maxLength={255} />
          <FormField label="Visitas de la voluntaria" name="monthlyVisits" maxLength={120} />
          <label className="field"><span className="field-label">Observaciones</span><textarea className="field-control" name="observations" maxLength={4000} rows={3} /></label>
          <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" loading={busy}>Guardar informe</Button></div>
        </form>
        <div className="form-grid psdel-report-filters"><FormField label="Filtrar por año" name="reportYearFilter" type="number" min="2000" max="2200" value={reportYearFilter} onChange={(event) => setReportYearFilter(event.target.value)} /><label className="field"><span className="field-label">Filtrar por trimestre</span><select className="field-control" value={reportQuarterFilter} onChange={(event) => setReportQuarterFilter(event.target.value)}><option value="">Todos los trimestres</option><option value="Q1">I trimestre</option><option value="Q2">II trimestre</option><option value="Q3">III trimestre</option><option value="Q4">IV trimestre</option></select></label><div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="button" variant="secondary" onClick={() => { setReportYearFilter(""); setReportQuarterFilter(""); }}>Limpiar filtros</Button></div></div>
        {reports.length ? <ul className="psdel-report-list">{reports.map((report) => <li key={String(report.id)}><strong>{String(report.year)} · {String(report.quarter)}</strong><span>Ahorro trimestral: L {String(report.savingsQuarterTotal ?? "—")} · Capital: L {String(report.totalCapital ?? "—")}</span><details><summary>Consultar todos los campos</summary><dl className="report-detail-list">{[["Saldo de ahorro previo", report.previousSavingsBalance], ["Ahorro acumulado", report.savingsCumulative], ["Interés trimestral", report.interestQuarterTotal], ["Saldo previo de intereses", report.previousInterestBalance], ["Intereses acumulados", report.interestCumulative], ["Multas trimestrales", report.finesQuarterTotal], ["Saldo previo de multas", report.previousFinesBalance], ["Multas acumuladas", report.finesCumulative], ["Préstamos trimestrales", report.loansQuarterTotal], ["Saldo previo de préstamos", report.previousLoansBalance], ["Préstamos acumulados", report.loansCumulative], ["Ratio del grupo", report.groupRatio], ["Promedio de asistencia", report.averageAttendance], ["Frecuencia de revisión del reglamento", report.regulationReviewFrequency], ["Temas de formación", report.trainingTopics], ["Persona formadora", report.trainingProvider], ["Voluntaria", report.volunteer], ["Visitas mensuales", report.monthlyVisits], ["Observaciones", report.observations], ["Evaluación", JSON.stringify(report.rubricScores ?? {})], ["Montos mensuales", JSON.stringify(report.months ?? [])]].map(([label, value]) => <div key={String(label)}><dt>{String(label)}</dt><dd>{String(value ?? "—")}</dd></div>)}</dl></details></li>)}</ul> : <p className="registry-empty-state">No hay informes para los filtros seleccionados.</p>}
        <PsdelEvidencePanel entityType="gag_group" entityId={selected.id} />
      </section> : null}
      <section className="panel">
        <div className="registry-list-heading"><div><h2 className="panel-heading">Redes PGAG</h2><p className="panel-description">Registra la red, aportes, inversión, gestión y coordinación.</p></div><CsvExport dataset="pgags" /></div>
        <h3 className="panel-heading">{editingPgag ? `Editar ${editingPgag.name}` : "Registrar PGAG"}</h3>
        <form key={editingPgag?.id ?? "new-pgag"} className="form-grid" onSubmit={(event) => void create(event, "pgag")}>
          <FormField label="Nombre de la PGAG" name="name" required maxLength={255} defaultValue={editingPgag?.name ?? ""} />
          <FormField label="Ubicación" name="location" maxLength={255} defaultValue={editingPgag?.location ?? ""} />
          <FormField label="Fecha de creación" name="createdOn" type="date" defaultValue={editingPgag?.createdOn?.slice(0, 10) ?? ""} />
          <FormField label="Contribución mensual (L)" name="monthlyContribution" type="number" min="0" step="0.01" defaultValue={editingPgag?.monthlyContribution ?? ""} />
          <FormField label="Ingresos trimestrales aproximados (L)" name="quarterlyIncome" type="number" min="0" step="0.01" defaultValue={editingPgag?.quarterlyIncome ?? ""} />
          <FormField label="Tipo de inversión" name="investmentType" maxLength={4000} defaultValue={editingPgag?.investmentType ?? ""} />
          <FormField label="Plan de acción" name="actionPlanProgress" maxLength={4000} defaultValue={editingPgag?.actionPlanProgress ?? ""} />
          <FormField label="Gestiones realizadas" name="managementActions" maxLength={4000} defaultValue={editingPgag?.managementActions ?? ""} />
          <FormField label="Roles de las gestiones" name="managementRoles" maxLength={4000} defaultValue={editingPgag?.managementRoles ?? ""} />
          <FormField label="Actores con quienes coordina" name="coordinatingActors" maxLength={4000} defaultValue={editingPgag?.coordinatingActors ?? ""} />
          <FormField label="Día de reunión" name="meetingDay" maxLength={40} defaultValue={editingPgag?.meetingDay ?? ""} />
          <FormField label="Hora de reunión" name="meetingTime" maxLength={80} defaultValue={editingPgag?.meetingTime ?? ""} />
          <FormField label="Representantes" name="representatives" maxLength={255} defaultValue={pgagRepName} />
          <FormField label="Teléfono de representantes" name="representativePhone" type="tel" maxLength={40} defaultValue={pgagRepPhone} />
          <FormField label="Voluntaria" name="volunteer" maxLength={255} defaultValue={editingPgag?.volunteer ?? ""} />
          <FormField label="Frecuencia de actualización del reglamento" name="regulationFrequency" maxLength={150} defaultValue={editingPgag?.regulationFrequency ?? ""} />
          <div className="panel-subsection"><h3 className="panel-heading">Seguimiento de la PGAG</h3><div className="form-grid">{[["monthlyMeeting", "¿Realizan reunión mensual?"], ["feesPaidOnTime", "¿Los GAG pagan a tiempo?"], ["recordsComplete", "¿Los registros están completos?"], ["regulationFollowed", "¿Cumplen el reglamento actualizado?"], ["actionPlanWithSevenRoles", "¿Ejecutan el plan con sus siete roles?"], ["financialAudits", "¿Realizan auditorías financieras?"], ["actionPlansEvaluated", "¿Evalúan los planes de acción?"]].map(([name, label]) => <FormField key={name} label={label} name={`rubric_${name}`} maxLength={255} defaultValue={editingPgag?.rubricScores?.[name] ?? ""} />)}</div></div>
          <label className="field"><span className="field-label">Observaciones</span><textarea className="field-control" name="observations" rows={3} maxLength={4000} defaultValue={editingPgag?.observations ?? ""} /></label>
          {user?.role === "administrador" ? <label className="field"><span className="field-label">Asignar a persona usuaria (opcional)</span><select className="field-control" name="assignedUserId" defaultValue={editingPgag?.assignedUserId ?? ""}><option value="">Sólo personal administrador</option>{assignable.map((item) => <option key={item.id} value={item.id}>{item.email}</option>)}</select></label> : null}
          <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" loading={busy}>{editingPgag ? "Guardar cambios" : "Registrar PGAG"}</Button>{editingPgag ? <Button type="button" variant="secondary" onClick={() => setEditingPgag(null)}>Cancelar</Button> : null}</div>
        </form>
        <DataTable caption="Redes PGAG de PSDEL" columns={pgagColumns} rows={pgags} rowKey={(row) => row.id} emptyMessage="Todavía no hay PGAG registrados." />
      </section>
      {selectedPgag ? <section className="panel" aria-labelledby="pgag-detail-title">
        <div className="registry-list-heading"><div><h2 id="pgag-detail-title" className="panel-heading">Detalle de {selectedPgag.name}</h2><p className="panel-description">Revisa y registra los GAG que forman parte de esta red.</p></div><Button variant="secondary" onClick={() => setSelectedPgag(null)}>Cerrar detalle</Button></div>
        <dl className="report-detail-list"><dt>Ubicación</dt><dd>{selectedPgag.location ?? "—"}</dd><dt>Fecha de creación</dt><dd>{selectedPgag.createdOn?.slice(0, 10) ?? "—"}</dd><dt>Contribución mensual</dt><dd>{selectedPgag.monthlyContribution ?? "—"}</dd><dt>Ingreso trimestral aproximado</dt><dd>{selectedPgag.quarterlyIncome ?? "—"}</dd><dt>Tipo de inversión</dt><dd>{selectedPgag.investmentType ?? "—"}</dd><dt>Plan de acción</dt><dd>{selectedPgag.actionPlanProgress ?? "—"}</dd><dt>Gestiones</dt><dd>{selectedPgag.managementActions ?? "—"}</dd><dt>Roles de gestión</dt><dd>{selectedPgag.managementRoles ?? "—"}</dd><dt>Actores de coordinación</dt><dd>{selectedPgag.coordinatingActors ?? "—"}</dd><dt>Reunión</dt><dd>{[selectedPgag.meetingDay, selectedPgag.meetingTime].filter(Boolean).join(" · ") || "—"}</dd><dt>Representantes</dt><dd>{JSON.stringify(selectedPgag.representatives ?? [])}</dd><dt>Voluntaria</dt><dd>{selectedPgag.volunteer ?? "—"}</dd><dt>Revisión del reglamento</dt><dd>{selectedPgag.regulationFrequency ?? "—"}</dd><dt>Evaluación</dt><dd>{JSON.stringify(selectedPgag.rubricScores ?? {})}</dd><dt>Observaciones</dt><dd>{selectedPgag.observations ?? "—"}</dd></dl>
        <h3 className="panel-heading">GAG que la conforman</h3>
        <ul className="psdel-evidence-list">{selectedPgag.memberships?.map((member) => <li key={member.id}><div><strong>{member.sourceGagName}</strong><span>{member.womenCount ?? "—"} mujeres · Cuota mensual: L {member.monthlyFee ?? "—"} · {member.representative ?? "Sin representante"} · {member.phone ?? "Sin teléfono"}</span>{member.roleNotes ? <span>{member.roleNotes}</span> : null}</div></li>)}</ul>
        {!selectedPgag.memberships?.length ? <p className="registry-empty-state">Aún no hay GAG asociados a esta PGAG.</p> : null}
        <form className="form-grid" onSubmit={(event) => void addPgagMember(event)}><h3 className="panel-heading">Agregar o actualizar un GAG integrante</h3><FormField label="Nombre del GAG" name="sourceGagName" required maxLength={255} /><FormField label="Cantidad de mujeres" name="womenCount" type="number" min="0" step="1" /><FormField label="Contribución mensual (L)" name="monthlyFee" type="number" min="0" step="0.01" /><FormField label="Representante" name="representative" maxLength={255} /><FormField label="Teléfono" name="phone" type="tel" maxLength={40} /><label className="field"><span className="field-label">Rol o notas</span><textarea className="field-control" name="roleNotes" rows={3} maxLength={4000} /></label><div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" loading={busy}>Guardar integrante</Button></div></form>
      </section> : null}
      <section className="panel">
        <div className="registry-list-heading"><div><h2 className="panel-heading">Grupos retirados</h2><p className="panel-description">Conserva fechas, población y situación de cierre para mantener el historial.</p></div><CsvExport dataset="retired-groups" /></div>
        <h3 className="panel-heading">{editingRetired ? `Editar ${editingRetired.name}` : "Registrar retiro"}</h3>
        <form key={editingRetired?.id ?? "new-retired"} className="form-grid" onSubmit={(event) => void create(event, "retired")}>
          <label className="field"><span className="field-label">Tipo de grupo</span><select className="field-control" name="kind" defaultValue={editingRetired?.kind ?? "GAG"}><option value="GAG">GAG</option><option value="PGAG">PGAG</option></select></label>
          <FormField label="Nombre" name="name" required maxLength={255} defaultValue={editingRetired?.name ?? ""} />
          <FormField label="Municipio" name="municipality" required maxLength={150} defaultValue={editingRetired?.municipality ?? ""} />
          <FormField label="Comunidad" name="community" maxLength={200} defaultValue={editingRetired?.community ?? ""} />
          <FormField label="Fecha de inicio" name="startedAt" type="date" defaultValue={editingRetired?.startedAt?.slice(0, 10) ?? ""} />
          <FormField label="Fecha de retiro" name="retiredAt" type="date" defaultValue={editingRetired?.retiredAt?.slice(0, 10) ?? ""} />
          <FormField label="Mujeres" name="womenCount" type="number" min="0" step="1" defaultValue={editingRetired?.womenCount ?? ""} />
          <FormField label="Niñas" name="girlsCount" type="number" min="0" step="1" defaultValue={editingRetired?.girlsCount ?? ""} />
          <FormField label="Niños" name="boysCount" type="number" min="0" step="1" defaultValue={editingRetired?.boysCount ?? ""} />
          <FormField label="Ahorro final (L)" name="finalSavings" type="number" min="0" step="0.01" defaultValue={editingRetired?.finalSavings ?? ""} />
          <FormField label="Préstamos al retiro (L)" name="finalLoans" type="number" min="0" step="0.01" defaultValue={editingRetired?.finalLoans ?? ""} />
          <FormField label="Motivo del retiro" name="reason" maxLength={4000} defaultValue={editingRetired?.reason ?? ""} />
          <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" loading={busy}>{editingRetired ? "Guardar cambios" : "Registrar retiro"}</Button>{editingRetired ? <Button type="button" variant="secondary" onClick={() => setEditingRetired(null)}>Cancelar</Button> : null}</div>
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
  const [editingParticipant, setEditingParticipant] = useState<EducationParticipant | null>(null);
  const [editingSession, setEditingSession] = useState<EducationSession | null>(null);
  const [attendanceSession, setAttendanceSession] = useState<EducationSession | null>(null);
  const [attendanceRows, setAttendanceRows] = useState<Array<{ id: string; status: string; notes: string | null; participant: Pick<EducationParticipant, "id" | "fullName" | "gender" | "phone" | "location"> }>>([]);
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
  useEffect(() => { if (attendanceSession) void psdelApi.attendance(attendanceSession.id).then(setAttendanceRows).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "No se pudo consultar la asistencia.")); else setAttendanceRows([]); }, [attendanceSession]);
  useEffect(() => {
    if (status === "authenticated" && user?.area === "PSDEL" && user.role === "administrador") void psdelApi.assignableUsers().then(setAssignable).catch(() => setAssignable([]));
  }, [status, user]);

  const participantColumns: DataTableColumn<EducationParticipant>[] = [
    { key: "fullName", header: "Nombre" }, { key: "gender", header: "Género" }, { key: "phone", header: "Celular" },
    { key: "location", header: "Lugar" }, { key: "economicActivity", header: "Actividad económica" },
    { id: "actions", key: "id", header: "Acciones", render: (row) => <Button variant="secondary" onClick={() => setEditingParticipant(row)} aria-label={`Editar ${row.fullName}`}>Editar</Button> },
  ];
  const sessionColumns: DataTableColumn<EducationSession>[] = [
    { key: "title", header: "Jornada" }, { key: "heldAt", header: "Fecha" }, { key: "municipality", header: "Municipio" },
    { key: "community", header: "Comunidad" }, { key: "technician", header: "Técnico de campo" },
    { id: "attendance", key: "id", header: "Participantes", render: (row) => row._count?.attendances ?? 0 },
    { id: "actions", key: "id", header: "Acciones", render: (row) => <div className="registry-row-actions"><Button variant="secondary" onClick={() => setAttendanceSession(row)} aria-label={`Consultar asistencia de ${row.title}`}>Asistencia</Button><Button variant="secondary" onClick={() => setEditingSession(row)} aria-label={`Editar ${row.title}`}>Editar</Button></div> },
  ];

  async function create(event: FormEvent<HTMLFormElement>, kind: "participant" | "session") {
    event.preventDefault(); setBusy(true); setError(null); setMessage(null);
    const formElement = event.currentTarget;
    const form = new FormData(formElement); const values = Object.fromEntries(form.entries());
    for (const key of Object.keys(values)) if (values[key] === "") delete values[key];
    try {
      if (kind === "participant") {
        if (editingParticipant) await psdelApi.updateParticipant(editingParticipant.id, values);
        else await psdelApi.createParticipant(values);
        setEditingParticipant(null);
      } else {
        if (editingSession) await psdelApi.updateSession(editingSession.id, values);
        else await psdelApi.createSession(values);
        setEditingSession(null);
      }
      formElement.reset(); setMessage(kind === "participant" ? "La ficha de la persona se guardó en el padrón de jornadas." : "La jornada se guardó."); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar el registro."); }
    finally { setBusy(false); }
  }

  async function registerAttendance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(null); setMessage(null);
    const formElement = event.currentTarget;
    const form = new FormData(formElement); const sessionId = String(form.get("sessionId") ?? ""); const participantId = String(form.get("participantId") ?? "");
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
        <h2 className="panel-heading">{editingParticipant ? `Editar ${editingParticipant.fullName}` : "Agregar persona"}</h2>
        <form key={editingParticipant?.id ?? "new-participant"} className="form-grid" onSubmit={(event) => void create(event, "participant")}>
          <FormField label="Nombre completo" name="fullName" required maxLength={255} defaultValue={editingParticipant?.fullName ?? ""} />
          <label className="field"><span className="field-label">Género</span><select className="field-control" name="gender" defaultValue={editingParticipant?.gender ?? ""}><option value="">Sin especificar</option><option value="M">Mujer</option><option value="H">Hombre</option><option value="Otro">Otro</option></select></label>
          <FormField label="Celular" name="phone" maxLength={40} autoComplete="tel" defaultValue={editingParticipant?.phone ?? ""} />
          <FormField label="Lugar" name="location" maxLength={255} defaultValue={editingParticipant?.location ?? ""} />
          <FormField label="Actividad económica" name="economicActivity" maxLength={255} defaultValue={editingParticipant?.economicActivity ?? ""} />
          {user?.role === "administrador" ? <label className="field"><span className="field-label">Asignar a persona usuaria (opcional)</span><select className="field-control" name="assignedUserId" defaultValue={editingParticipant?.assignedUserId ?? ""}><option value="">Sólo personal administrador</option>{assignable.map((item) => <option key={item.id} value={item.id}>{item.email}</option>)}</select></label> : null}
          <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" loading={busy}>{editingParticipant ? "Guardar cambios" : "Agregar persona"}</Button>{editingParticipant ? <Button type="button" variant="secondary" onClick={() => setEditingParticipant(null)}>Cancelar</Button> : null}</div>
        </form>
        <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void load(); }}><FormField label="Buscar participante" name="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre o lugar" /><div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" variant="secondary" loading={busy}>Buscar</Button></div></form>
        <DataTable caption="Participantes de jornadas PSDEL" columns={participantColumns} rows={participants} rowKey={(row) => row.id} emptyMessage="Todavía no hay participantes registrados." />
      </section>
      <section className="panel">
        <div className="registry-list-heading"><div><h2 className="panel-heading">Jornadas</h2><p className="panel-description">La hoja de participantes no incluye fechas de sesiones; registra cada jornada cuando ocurra.</p></div><CsvExport dataset="sessions" /></div>
        <h2 className="panel-heading">{editingSession ? `Editar ${editingSession.title}` : "Registrar jornada"}</h2>
        <form key={editingSession?.id ?? "new-session"} className="form-grid" onSubmit={(event) => void create(event, "session")}>
          <FormField label="Nombre de la jornada" name="title" required maxLength={255} defaultValue={editingSession?.title ?? ""} />
          <FormField label="Fecha" name="heldAt" type="date" defaultValue={editingSession?.heldAt?.slice(0, 10) ?? ""} />
          <FormField label="Municipio" name="municipality" maxLength={150} defaultValue={editingSession?.municipality ?? ""} />
          <FormField label="Comunidad" name="community" maxLength={200} defaultValue={editingSession?.community ?? ""} />
          <FormField label="Temas" name="topics" maxLength={4000} defaultValue={editingSession?.topics ?? ""} />
          <FormField label="Técnico de campo" name="technician" maxLength={255} defaultValue={editingSession?.technician ?? ""} />
          <label className="field"><span className="field-label">Observaciones</span><textarea className="field-control" name="observations" rows={3} maxLength={4000} defaultValue={editingSession?.observations ?? ""} /></label>
          {user?.role === "administrador" ? <label className="field"><span className="field-label">Asignar a persona usuaria (opcional)</span><select className="field-control" name="assignedUserId" defaultValue={editingSession?.assignedUserId ?? ""}><option value="">Sólo personal administrador</option>{assignable.map((item) => <option key={item.id} value={item.id}>{item.email}</option>)}</select></label> : null}
          <div className="field field-actions"><span className="field-label">&nbsp;</span><Button type="submit" loading={busy}>{editingSession ? "Guardar cambios" : "Registrar jornada"}</Button>{editingSession ? <Button type="button" variant="secondary" onClick={() => setEditingSession(null)}>Cancelar</Button> : null}</div>
        </form>
        <DataTable caption="Jornadas PSDEL" columns={sessionColumns} rows={sessions} rowKey={(row) => row.id} emptyMessage="Todavía no hay jornadas registradas." />
        {attendanceSession ? <section className="panel-subsection" aria-labelledby="attendance-title"><div className="registry-list-heading"><div><h3 id="attendance-title" className="panel-heading">Asistencia · {attendanceSession.title}</h3><p className="panel-description">{attendanceRows.length} personas registradas.</p></div><Button type="button" variant="secondary" onClick={() => setAttendanceSession(null)}>Cerrar</Button></div><DataTable caption={`Asistencia de ${attendanceSession.title}`} columns={[{ id: "person-name", key: "participant", header: "Nombre", render: (row) => row.participant.fullName }, { id: "person-gender", key: "participant", header: "Género", render: (row) => row.participant.gender ?? "—" }, { id: "person-phone", key: "participant", header: "Celular", render: (row) => row.participant.phone ?? "—" }, { key: "status", header: "Estado", render: (row) => row.status === "attended" ? "Asistió" : row.status }, { key: "notes", header: "Observaciones", render: (row) => row.notes ?? "—" }]} rows={attendanceRows} rowKey={(row) => row.id} emptyMessage="Todavía no se ha registrado asistencia en esta jornada." /></section> : null}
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
