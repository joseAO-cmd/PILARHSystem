"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { RegistryHeader } from "@/components/registry/RegistryAccess";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { psdelApi, type EducationParticipant, type PsdelSource } from "@/lib/psdel-api";
import { usePsdelSessionGate } from "./usePsdelSessionGate";

const blankPerson = { fullName: "", gender: "", phone: "", location: "", economicActivity: "" };
const blankGroup = { title: "", municipality: "", community: "", heldAt: "" };
const periodFields = [["municipality", "Municipios"], ["programLead", "Encargada de programa"], ["sponsor", "Organización promotora"]] as const;
const blankPeriodDetails = { municipality: "", programLead: "", sponsor: "" };

const gagFields = [
  ["meetingDay", "Dia de Reunión", "text", 40],
  ["meetingTime", "Hora de Reunión", "text", 80],
  ["lifeYears", "TIEMPO DE VIDA DEL GRUPO", "text", 120],
  ["womenCount", "TOTAL DE MUJERES", "number", undefined],
  ["girlsCount", "NIÑAS 0 a 18 años", "number", undefined],
  ["boysCount", "NIÑOS 0 a 18años", "number", undefined],
  ["weeklySavingsQuota", "CUOTA DE AHORRO SEMANAL", "number", undefined],
  ["volunteer", "VOLUNTARIA", "text", 255],
] as const;

export function PsdelRegistrationContent({ source }: { source: PsdelSource }) {
  const { gate, session } = usePsdelSessionGate(source);
  const router = useRouter();
  const [step, setStep] = useState(1);
  const previousStep = useRef(step);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const [options, setOptions] = useState<Awaited<ReturnType<typeof psdelApi.registrationOptions>>>();
  const [newProject, setNewProject] = useState("");
  const [periodChoice, setPeriodChoice] = useState("");
  const [newPeriod, setNewPeriod] = useState({ year: "", quarter: "", ...blankPeriodDetails });
  const [periodEdits, setPeriodEdits] = useState<Partial<typeof blankPeriodDetails>>({});
  const [groupKind, setGroupKind] = useState<"GAG" | "PGAG">("GAG");
  const [pgagReport, setPgagReport] = useState<Record<string, string>>({});
  const [report, setReport] = useState<Record<string, string>>({});
  const [project, setProject] = useState("");
  const [groupId, setGroupId] = useState("");
  const [group, setGroup] = useState(blankGroup);
  const [representative2, setRepresentative2] = useState({ name: "", phone: "" });
  const [gag, setGag] = useState<Record<string, string>>({});
  const [suggestions, setSuggestions] = useState<EducationParticipant[]>([]);
  const [participantId, setParticipantId] = useState<string>();
  const [suggestionStatus, setSuggestionStatus] = useState("");
  const personStep = source === "education" ? 2 : 3;
  const [person, setPerson] = useState(blankPerson);
  const [pending, setPending] = useState<"save" | "cancel" | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const consultationPath = source === "education" ? "/psdel/jornadas" : "/psdel/grupos";
  const period = periodChoice ? { year: Number(periodChoice.split(":")[0]), quarter: periodChoice.split(":")[1] } : undefined;
  const selectedPeriod = options?.periods.find(({ year, quarter }) => `${year}:${quarter}` === periodChoice);
  const quarter = period?.quarter || newPeriod.quarter;
  const monthNames = [
    ["Enero", "Febrero", "Marzo"], ["Abril", "Mayo", "Junio"],
    ["Julio", "Agosto", "Septiembre"], ["Octubre", "Noviembre", "Diciembre"],
  ][Number(quarter.slice(1)) - 1] ?? [];
  const registerPgagReport = source === "gag" && groupKind === "PGAG";
  const registerGagReport = source === "gag" && !registerPgagReport;

  useEffect(() => {
    if (gate || session.status !== "authenticated" || session.user.area !== "PSDEL") return;
    let current = true;
    void psdelApi.registrationOptions().then((data) => { if (current) setOptions(data); }).catch((cause: Error) => { if (current) setError(cause.message); });
    return () => { current = false; };
  }, [session.status, session.user?.area, session.user?.role, session.user?.psdelModule, source]);

  useEffect(() => {
    if (gate || session.status !== "authenticated" || session.user.area !== "PSDEL" || source !== "education" || step !== personStep || participantId || person.fullName.trim().length < 2) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void psdelApi.suggestParticipants(person.fullName.trim())
        .then((items) => { if (active) { setSuggestions(items); setSuggestionStatus(items.length ? `${items.length} coincidencias` : "Sin coincidencias. Puedes registrar a una persona nueva."); } })
        .catch(() => { if (active) setSuggestionStatus("No se pudieron cargar las sugerencias."); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [participantId, person.fullName, personStep, session.status, session.user?.area, session.user?.role, session.user?.psdelModule, source, step]);

  function chooseParticipant(item: EducationParticipant) {
    setParticipantId(item.id);
    setPerson({ fullName: item.fullName, gender: item.gender ?? "", phone: item.phone ?? "", location: item.location ?? "", economicActivity: item.economicActivity ?? "" });
    setSuggestions([]); setSuggestionStatus("Datos de la persona seleccionada.");
  }

  async function save(finish: boolean) {
    setPending(null); setBusy(true); setError(""); setMessage("");
    try {
      const quarterData = {
        ...Object.fromEntries(Object.entries(report).filter(([key, value]) => !key.startsWith("month") && !key.startsWith("rubric_") && value)),
        rubricScores: Object.fromEntries(Object.entries(report).filter(([key, value]) => key.startsWith("rubric_") && value).map(([key, value]) => [key.slice(7), Number(value)])),
        year: period?.year ?? Number(newPeriod.year), quarter,
        months: monthNames.map((_, index) => ({
          month: index + 1,
          ...Object.fromEntries(["savings", "interest", "fines", "loans"].flatMap((key) => {
            const value = report[`month-${index}-${key}`];
            return value ? [[key, Number(value)]] : [];
          })),
        })),
      };
      const result = await psdelApi.register({ source, project: source === "education" ? project || undefined : undefined,
        newProject: source === "education" ? newProject.trim() || undefined : undefined,
        period: source === "gag" && period ? { ...period, ...periodEdits } : undefined,
        newPeriod: source === "gag" && !period ? { ...newPeriod, year: Number(newPeriod.year) } : undefined,
        quarterReport: registerGagReport && Object.values(report).some(Boolean) ? quarterData : undefined,
        pgagReport: registerPgagReport && Object.values(pgagReport).some(Boolean) ? { ...pgagReport, income: Number(pgagReport.income || 0), expenses: Number(pgagReport.expenses || 0) } : undefined,
        pgag: registerPgagReport && !groupId ? { name: group.title, location: group.community, ...(group.heldAt ? { createdOn: group.heldAt } : {}) } : undefined,
        sessionId: groupId || undefined,
        group: groupId ? undefined : Object.fromEntries(Object.entries(group).filter(([, value]) => value)),
        gag: registerGagReport && !groupId ? {
          ...Object.fromEntries(Object.entries(gag).filter(([, value]) => value)),
          name: group.title, municipality: group.municipality,
          representatives: [{ name: person.fullName, phone: person.phone }, ...(representative2.name || representative2.phone ? [representative2] : [])],
          ...(group.heldAt ? { startedAt: group.heldAt } : {}),
        } : undefined,
        participant: person, participantId,
      });
      setGroupId(result.groupId);
      if (period && Object.keys(periodEdits).length) {
        setOptions((current) => current && ({
          ...current,
          periods: current.periods.map((item) => item.year === period.year && item.quarter === period.quarter
            ? { ...item, ...periodEdits }
            : item),
        }));
        setPeriodEdits({});
      }
      if (finish) router.push(`${consultationPath}/${result.groupId}`);
      else { setReport({}); setPgagReport({}); setParticipantId(undefined); setSuggestions([]); setSuggestionStatus(""); setPerson(blankPerson); setMessage("Participante guardado. Puedes registrar otra persona."); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo guardar el registro."); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    if (step === 1 && (source === "education" ? !project && !newProject.trim() : !period && !newPeriod.quarter)) {
      setError(source === "education" ? "Selecciona un proyecto o escribe uno nuevo." : "Selecciona un trimestre o completa el trimestre nuevo.");
      return;
    }
    setError("");
    if (step < personStep) setStep(step + 1);
    else if (action === "another") void save(false);
    else setPending("save");
  }

  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    stepHeading.current?.focus();
  }, [step]);

  if (gate) return gate;
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Registro · PSDEL" title={source === "gag" ? "GAG y PGAG" : "Educación Financiera"} description={source === "education" ? (step === 1 ? "Selecciona el proyecto y la actividad." : "Registra una persona en la actividad.") : ["Selecciona el trimestre.", "Registra los datos del GAG o PGAG.", "Registra una persona en el grupo."][step - 1]} area="PSDEL" />
    {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
    {message ? <Notice tone="success" title="Registro de participantes" announce>{message}</Notice> : null}
    <section className="panel">
      <h2 ref={stepHeading} tabIndex={-1} className="panel-title">Paso {step} de {personStep}</h2>
      <form className="registry-form" onSubmit={submit}>
        <div className="registry-form-grid">
          {step === 1 && source === "education" ? <>
            <label className="field"><span className="field-label">Proyecto</span><select className="field-control" value={project} disabled={Boolean(newProject.trim())} onChange={(event) => { setProject(event.target.value); setGroupId(""); }}><option value="">Selecciona un proyecto</option>{options?.projects.map(({ name }) => <option key={name}>{name}</option>)}</select></label>
            <FormField label="Proyecto nuevo" name="newProject" maxLength={255} disabled={Boolean(project)} value={newProject} onChange={(event) => { setNewProject(event.target.value); setGroupId(""); }} />
          </> : null}
          {step === 1 && source === "gag" ? <>
            <label className="field"><span className="field-label">Selecciona un trimestre</span><select className="field-control" disabled={Boolean(newPeriod.quarter || newPeriod.year)} value={periodChoice} onChange={(event) => { setPeriodChoice(event.target.value); setPeriodEdits({}); }}><option value="">Trimestres existentes</option>{options?.periods.map(({ year, quarter }) => <option key={`${year}:${quarter}`} value={`${year}:${quarter}`}>{quarter.replace("Q", "Trimestre ")} · {year}</option>)}</select></label>
            <fieldset className="registry-form-wide"><legend>{period ? "Datos del trimestre seleccionado" : "Trimestre nuevo"}</legend>
              <div className="registry-form-grid registry-form-grid-compact">
              {!period ? <><label className="field"><span className="field-label">Trimestre</span><select className="field-control" value={newPeriod.quarter} onChange={(event) => setNewPeriod({ ...newPeriod, quarter: event.target.value })}><option value="">Selecciona</option>{["Q1", "Q2", "Q3", "Q4"].map((value) => <option key={value} value={value}>{value.replace("Q", "Trimestre ")}</option>)}</select></label>
              <FormField label="Año" name="periodYear" type="number" min={2000} max={2200} required={Boolean(newPeriod.quarter)} value={newPeriod.year} onChange={(event) => setNewPeriod({ ...newPeriod, year: event.target.value })} /></> : null}
              {periodFields.map(([key, label]) => <FormField key={key} name={key} label={label} maxLength={255}
                value={period ? periodEdits[key] ?? selectedPeriod?.[key] ?? "" : newPeriod[key]}
                onChange={(event) => {
                  const value = event.target.value;
                  if (period) setPeriodEdits((current) => ({ ...current, [key]: value }));
                  else setNewPeriod((current) => ({ ...current, [key]: value }));
                }} />)}
              </div>
            </fieldset>
          </> : null}
          {(source === "education" ? step === 1 && (project || newProject.trim()) : step === 2) ? <>
            {!groupId ? <>
              {source === "gag" ? <label className="field"><span className="field-label">Tipo de grupo</span><select className="field-control" value={groupKind} onChange={(event) => setGroupKind(event.target.value === "PGAG" ? "PGAG" : "GAG")}><option>GAG</option><option>PGAG</option></select></label> : null}
              <FormField label={source === "gag" ? (groupKind === "PGAG" ? "NOMBRE DE LA PGAG" : "NOMBRE DEL GAG") : "Nombre de la actividad"} name="group" required maxLength={255} value={group.title} onChange={(event) => setGroup({ ...group, title: event.target.value })} />
              <FormField label="Municipio" name="municipality" required={registerGagReport} maxLength={150} value={group.municipality} onChange={(event) => setGroup({ ...group, municipality: event.target.value })} />
              <FormField label={source === "gag" ? "Comunidad/Barrio o Caserio" : "Comunidad"} name="community" maxLength={200} value={group.community} onChange={(event) => setGroup({ ...group, community: event.target.value })} />
              <FormField label={source === "gag" ? "FECHA INICIO DEL GAG" : "Fecha de la actividad"} name="date" type="date" value={group.heldAt} onChange={(event) => setGroup({ ...group, heldAt: event.target.value })} />
              {registerGagReport ? gagFields.map(([key, label, type, maxLength]) => (
                <FormField key={key} name={key} label={label} type={type} maxLength={maxLength} min={type === "number" ? 0 : undefined} max={type === "number" && key !== "weeklySavingsQuota" ? 32767 : undefined} step={key === "weeklySavingsQuota" ? "0.01" : undefined} value={gag[key] ?? ""} onChange={(event) => setGag({ ...gag, [key]: event.target.value })} />
              )) : null}
            </> : null}
          </> : null}
          {step === personStep ? <>
            {registerPgagReport ? <fieldset className="registry-form-wide"><legend>Informe del trimestre · PGAG</legend>
              <div className="registry-form-grid">
                {([["income", "Ingresos de la PGAG este trimestre"], ["expenses", "Egresos de la PGAG este trimestre"]] as const).map(([key, label]) => <FormField key={key} name={key} label={label} type="number" min={0} step="0.01" value={pgagReport[key] ?? ""} onChange={(event) => setPgagReport({ ...pgagReport, [key]: event.target.value })} />)}
                {([["investments", "Inversiones rentables"], ["challenges", "Retos del trimestre"], ["positives", "Aspectos positivos"]] as const).map(([key, label]) => <FormField key={key} name={key} label={label} maxLength={4000} value={pgagReport[key] ?? ""} onChange={(event) => setPgagReport({ ...pgagReport, [key]: event.target.value })} />)}
              </div>
            </fieldset> : null}
            {registerGagReport ? <fieldset className="registry-form-wide">
              <legend>Informe del trimestre</legend>
              <div className="registry-form-grid">
                {monthNames.map((month, index) => <fieldset key={month}><legend>{month}</legend>
                  {([["savings", "Ahorro"], ["interest", "Intereses"], ["fines", "Multas"], ["loans", "Dinero en préstamos"]] as const).map(([key, label]) => {
                    const name = `month-${index}-${key}`;
                    return <FormField key={name} name={name} label={label} type="number" min={0} step="0.01" value={report[name] ?? ""} onChange={(event) => setReport({ ...report, [name]: event.target.value })} />;
                  })}
                </fieldset>)}
                {([["previousSavingsBalance", "Ahorro acumulado anterior"], ["previousInterestBalance", "Intereses acumulados anteriores"], ["previousFinesBalance", "Multas del trimestre anterior"], ["previousLoansBalance", "Préstamos acumulados anteriores"], ["averageAttendance", "Promedio de socias asistentes"]] as const).map(([key, label]) => <FormField key={key} name={key} label={label} type="number" min={0} step="0.01" value={report[key] ?? ""} onChange={(event) => setReport({ ...report, [key]: event.target.value })} />)}
                {([["regulationReviewFrequency", "Frecuencia de revisión del reglamento"], ["trainingTopics", "Módulos y temas de formación"], ["trainingProvider", "Quién dio la formación"], ["monthlyVisits", "Visitas de la voluntaria"], ["observations", "Observaciones"]] as const).map(([key, label]) => <FormField key={key} name={key} label={label} value={report[key] ?? ""} onChange={(event) => setReport({ ...report, [key]: event.target.value })} />)}
                {([["businessesSupportedByLoans", "Socias con negocios financiados por préstamos"], ["womenAchievingGoals", "Socias que lograron sus objetivos individuales"]] as const).map(([key, label]) => <FormField key={key} name={key} label={label} type="number" min={0} step={1} value={report[`rubric_${key}`] ?? ""} onChange={(event) => setReport({ ...report, [`rubric_${key}`]: event.target.value })} />)}
                {([["weeklyMeeting", "Reunión semanal"], ["womenTakeTurnsFacilitating", "Las socias moderan"], ["womenSaveEqually", "Ahorran por igual"], ["loansRepaidOnTime", "Devuelven préstamos a tiempo"], ["booksUpToDate", "Libros actualizados"], ["regulationsFollowed", "Cumplen el reglamento"], ["selfEvaluationCompleted", "Autoevaluación"], ["actionPlanExecuted", "Ejecutan el plan de acción"], ["partOfPgag", "Forma parte de una PGAG"]] as const).map(([key, label]) => <label key={key} className="field"><span className="field-label">{label}</span><select className="field-control" value={report[`rubric_${key}`] ?? ""} onChange={(event) => setReport({ ...report, [`rubric_${key}`]: event.target.value })}><option value="">Sin valoración</option><option value="2">2 · Un poco</option><option value="4">4 · Más de la mitad</option><option value="6">6 · Cumplido</option></select></label>)}
              </div>
            </fieldset> : null}
            {source === "education" ? <div>
              <FormField label="Nombre" name="fullName" required maxLength={255} autoComplete="off" value={person.fullName} onChange={(event) => {
                setPerson(participantId ? { ...blankPerson, fullName: event.target.value } : { ...person, fullName: event.target.value });
                setParticipantId(undefined); setSuggestions([]); setSuggestionStatus("");
              }} />
              <p className="field-helper" role="status">{suggestionStatus}</p>
              {suggestions.length ? <ul aria-label="Coincidencias de nombre">{suggestions.map((item) => (
                <li key={item.id}><Button variant="secondary" onClick={() => chooseParticipant(item)}>{[item.fullName, item.location, item.phone].filter(Boolean).join(" · ")}</Button></li>
              ))}</ul> : null}
            </div> : null}
            {([["fullName", source === "gag" ? "REPRESENTANTE 1" : "Nombre", 255], ["gender", "Genero", 40], ["phone", source === "gag" ? "TELÉFONO" : "Celular", 40], ["location", source === "gag" ? "UBICACIÓN" : "Lugar", 255], ["economicActivity", "Actividad económica", 255]] as const).filter(([key]) => source === "education" ? key !== "fullName" : key === "fullName" || key === "phone").map(([key, label, maxLength]) =>
              <FormField key={key} label={label} name={key} type={key === "phone" ? "tel" : "text"} required={key === "fullName"} readOnly={Boolean(participantId)} maxLength={maxLength} value={person[key]} onChange={(event) => setPerson((value) => ({ ...value, [key]: event.target.value }))} />)}
            {registerGagReport && !groupId ? <>
              <FormField label="REPRESENTANTE 2" name="representative2" maxLength={255} value={representative2.name} onChange={(event) => setRepresentative2({ ...representative2, name: event.target.value })} />
              <FormField label="Teléfono del representante 2" name="representative2Phone" type="tel" maxLength={40} value={representative2.phone} onChange={(event) => setRepresentative2({ ...representative2, phone: event.target.value })} />
            </> : null}
          </> : null}
        </div>
        <div className="action-row">
          {step > 1 ? <Button variant="secondary" disabled={busy} onClick={() => setStep(step === personStep ? 1 : step - 1)}>Volver</Button> : null}
          <Button type="submit" loading={busy}>{step === personStep ? "Guardar" : "Continuar"}</Button>
          {step === personStep ? <Button type="submit" value="another" variant="secondary" disabled={busy}>Registrar otra persona</Button> : null}
          <Button variant="secondary" disabled={busy} onClick={() => setPending("cancel")}>Cancelar</Button>
        </div>
      </form>
    </section>
    <ConfirmationDialog open={pending !== null} title={pending === "save" ? "Guardar registro" : "Cancelar registro"}
      description={pending === "save" ? (source === "education" ? "Se guardará la persona y se abrirá la ficha de la actividad." : "Se guardará la persona y se abrirá la ficha del grupo.") : "Se descartarán los campos de la persona que estás registrando."}
      confirmLabel={pending === "save" ? "Guardar" : "Cancelar registro"} destructive={pending === "cancel"} onCancel={() => setPending(null)}
      onConfirm={() => pending === "save" ? void save(true) : router.push(groupId ? `${consultationPath}/${groupId}` : consultationPath)} />
  </div>;
}
