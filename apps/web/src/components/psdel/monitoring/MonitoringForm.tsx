"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { FormField } from "@/components/ui/FormField";
import { useFormErrorDialog } from "@/components/ui/FormErrorDialog";
import { useAuthSession } from "@/components/layout/AuthSessionProvider";
import { Notice } from "@/components/ui/Notice";
import { ApiRequestError } from "@/lib/auth-api";
import { extraRegistryApi } from "@/lib/registry-api";
import { readActivityRegistrationDraft, type ActivityRegistrationDraft } from "@/lib/activity-registration-draft";
import { monitoring, type Field, type Kind, type Option, type Row, type Values, type Workspace } from "@/lib/psdel-monitoring-api";
import { Details, recordDetails } from "./MonitoringConsultation";
import { Choice, MoneyField } from "./MonitoringFields";
import { catalogLookup, defaultDestination, financePath, find, formatMoney, rseActivitiesPath } from "./monitoring-view";
import { extraPersonReturn } from "./ExtraRegistryRoute";

function optionsFor(field: Field, workspace: Workspace): Option[] | undefined {
  if (field.type === "department") return workspace.departments.map((value) => ({ value, label: value }));
  if (field.category) return workspace.rows.filter((row) => row.kind === "catalog" && row.data.category === field.category)
    .map((row) => ({ value: String(row.data.code), label: row.name }))
    .sort((a, b) => field.category === "quarter" ? a.value.localeCompare(b.value) : a.label.localeCompare(b.label, "es-HN"));
  if (!field.reference) return;
  return workspace.rows.filter((row) => row.kind === field.reference).map((row) => {
    const label = row.kind === "gag-project"
      ? `${row.name} - ${row.data.year} - ${catalogLookup(workspace, "quarter", row.data.quarter)}`
      : row.kind === "rse-investment" ? `${row.name} - ${formatMoney(row.amount)}` : row.name;
    return { value: row.id, label };
  }).sort((a, b) => a.label.localeCompare(b.label, "es-HN"));
}

export function MonitoringForm({ workspace, kind, editing, query, afterSave, afterCancel }: {
  workspace: Workspace; kind: Kind; editing?: Row; query: Record<string, string>; afterSave?: string; afterCancel?: string;
}) {
  const router = useRouter();
  const { user } = useAuthSession();
  const personForm = ["gag-person", "education-person", "extra-person"].includes(kind);
  const extraReturn = personForm && !editing ? extraPersonReturn(query) : undefined;
  const [activityOptions, setActivityOptions] = useState<Awaited<ReturnType<typeof extraRegistryApi.activityOptions>>>();
  const [activityOptionsError, setActivityOptionsError] = useState("");
  const [activityDraft, setActivityDraft] = useState<ActivityRegistrationDraft | null>();
  const [draftOrganizationId, setDraftOrganizationId] = useState<string>();
  const [values, setValues] = useState<Values>(() => ({
    ...(query.parent && find(workspace, query.parent) ? { parentId: query.parent } : {}),
    ...(query.category ? { category: query.category } : {}),
    ...(editing?.data ?? {}),
    ...(editing ? { parentId: find(workspace, editing.parentId)?.id ?? "" } : {}),
    ...(editing?.amount !== null && editing?.amount !== undefined ? { amount: editing.amount } : {}),
  }));
  const groupOptionsId = useId();
  const [savedActivity, setSavedActivity] = useState<Row>();
  const [recentGroups, setRecentGroups] = useState<string[]>([]);
  const emblematicKeys = ["emblematicName", "emblematicLocation", "emblematicActivity"];
  const hasEmblematic = emblematicKeys.some((key) => Boolean(String(values[key] ?? "").trim()));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const { formErrorDialog, reportFormError } = useFormErrorDialog(setError);
  const [conflict, setConflict] = useState("");
  const [success, setSuccess] = useState("");
  const errorRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const submitLock = useRef(false);
  const definition = workspace.forms[kind];
  const destination = afterSave ?? defaultDestination(kind, workspace, query);
  const canRepeat = !editing && !extraReturn && (kind.endsWith("-person") || kind === "rse-project" || kind === "gag-activity");
  const category = String(values.category ?? "");
  const fixedCodes = workspace.fixedCatalogCodes[category];
  const availableCodes = fixedCodes ? Object.entries(fixedCodes).filter(([code]) =>
    !workspace.rows.some((row) => row.kind === "catalog" && row.data.category === category && row.data.code === code),
  ).map(([value, label]) => ({ value, label })) : [];
  const selectedInvestment = kind === "rse-project" ? find(workspace, String(values.parentId ?? "")) : undefined;
  const selectedProvider = selectedInvestment ? find(workspace, selectedInvestment.parentId) : undefined;
  const grouped = new Map<string, Field[]>();
  for (const field of definition.fields) {
    const section = field.section ?? "Datos generales";
    grouped.set(section, [...(grouped.get(section) ?? []), field]);
  }

  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  useEffect(() => {
    if (!personForm || extraReturn) return;
    let current = true;
    void extraRegistryApi.activityOptions().then((rows) => { if (current) setActivityOptions(rows); })
      .catch((cause: unknown) => { if (current) setActivityOptionsError(cause instanceof Error ? cause.message : "No se pudieron cargar las actividades extras."); });
    return () => { current = false; };
  }, [extraReturn, personForm]);

  useEffect(() => {
    if (!extraReturn || !user) return;
    if (query.borrador) {
      try {
        const restored = readActivityRegistrationDraft(user.id, query.borrador, true);
        setActivityDraft(restored);
        setDraftOrganizationId(restored?.form.rosterGroupId);
      } catch {
        setActivityDraft(null);
      }
    } else if (query.lista) {
      let current = true;
      void extraRegistryApi.activity(query.lista).then((row) => { if (current) setDraftOrganizationId(row.rosterGroupId ?? undefined); })
        .catch((cause: unknown) => { if (current) setActivityOptionsError(cause instanceof Error ? cause.message : "No se pudo recuperar la actividad extra."); });
      return () => { current = false; };
    }
  }, [extraReturn, query.borrador, query.lista, user]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current || extraReturn && !draftOrganizationId) return;
    const repeat = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("data-repeat") === "true";
    submitLock.current = true;
    setSaving(true); setError(""); setConflict(""); setSuccess("");
    try {
      if (kind === "gag-activity" && repeat && !hasEmblematic) {
        setError("Completa los datos de la actividad emblemática para agregar otra.");
        return;
      }
      if (savedActivity && !hasEmblematic && !values.notes) { router.push(destination); return; }
      const row = savedActivity
        ? await monitoring.save("gag-emblematic", { ...values, parentId: savedActivity.id })
        : await monitoring.save(kind, { ...values, ...(draftOrganizationId ? { extraOrganizationId: draftOrganizationId } : {}) }, editing?.id);
      if (extraReturn) {
        router.replace(`${extraReturn}${extraReturn.includes("?") ? "&" : "?"}persona=${encodeURIComponent(row.id)}`);
        return;
      }
      if (!repeat) {
        if (kind === "rse-project" && row.parentId && afterSave?.startsWith(`${financePath}/`)) {
          router.push(`${financePath}/${row.parentId}/${row.id}`);
        } else if (kind === "rse-activity" && row.parentId && editing?.parentId && afterSave === rseActivitiesPath(editing.parentId)) {
          router.push(rseActivitiesPath(row.parentId));
        } else {
          router.push(destination);
        }
        return;
      }
      if (kind === "gag-activity") {
        setSavedActivity(savedActivity ?? row);
        setValues((previous) => ({ ...previous, emblematicName: "", emblematicLocation: "", emblematicActivity: "", notes: "" }));
        setSuccess("Actividad emblemática guardada. Puedes registrar otra o finalizar.");
        formRef.current?.querySelector<HTMLInputElement>('[name="emblematicName"]')?.focus();
        return;
      }
      if (kind === "gag-person" && row.data.groupName) {
        setRecentGroups((previous) => [...previous, String(row.data.groupName)]);
      }
      setValues({ ...(row.parentId ? { parentId: row.parentId } : {}), ...(values.extraActivityId ? { extraActivityId: values.extraActivityId } : {}) });
      setSuccess(kind === "rse-project" ? "Proyecto guardado. Puedes registrar otro." : "Persona guardada. Puedes registrar otra.");
      formRef.current?.querySelector<HTMLInputElement>(kind === "rse-project" ? '[name="name"]' : '[name="firstName"]')?.focus();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "No se pudo guardar el registro.";
      if (cause instanceof ApiRequestError && cause.status === 409 && (kind === "rse-project" || kind === "rse-activity" || kind === "rse-investment")) setConflict(message);
      else reportFormError(cause, "No se pudo guardar el registro.");
    } finally {
      submitLock.current = false;
      setSaving(false);
    }
  }

  return <section className="panel">
    <form className="registry-form" onSubmit={save} ref={formRef}>
      {error ? <div tabIndex={-1} ref={errorRef}><Notice title="Revisa el registro" tone="error" announce>{error}</Notice></div> : null}
      {success ? <p role="status" className="panel-description">{success}</p> : null}
      {kind === "catalog" && !editing && !query.category ? <Choice label="Categoría" value={category} required
        placeholder="Selecciona una categoría" onChange={(value) => setValues({ ...values, category: value })}
        options={Object.entries(workspace.catalogLabels).map(([value, label]) => ({ value, label }))} /> : null}
      {kind === "catalog" && !editing && fixedCodes ? <Choice label="Opción del sistema" value={String(values.code ?? "")} required
        placeholder={availableCodes.length ? "Selecciona una opción" : "Todas las opciones ya están registradas"}
        options={availableCodes} onChange={(value) => setValues({ ...values, code: value, label: fixedCodes[value] ?? "" })} /> : null}
      {Array.from(grouped, ([section, fields]) => <fieldset key={section} className="monitoring-fieldset" disabled={Boolean(savedActivity) && section === "Datos generales"}>
        <legend>{section}</legend>
        <div className="registry-form-grid">
          {fields.map((field) => {
            const value = String(values[field.key] ?? "");
            const change = (next: string) => setValues((previous) => ({ ...previous, [field.key]: next,
              ...(field.key === "measurement" && next !== "people" ? { segment: "" } : {}) }));
            const options = optionsFor(field, workspace);
            const label = field.label;
            if (kind === "gag-person" && field.key === "groupName") {
              const options = [...new Set([...recentGroups, ...workspace.rows.flatMap((row) => {
                const groupName = row.kind === "catalog" && row.data.category === "gagGroupName"
                  ? row.name : row.data.groupName;
                return groupName ? [String(groupName)] : [];
              })])].sort((a, b) => a.localeCompare(b, "es-HN"));
              return <div key={field.key}>
                <FormField name={field.key} label={label} list={groupOptionsId} maxLength={200} value={value}
                  helperText="Selecciona un grupo existente o escribe un nombre nuevo." onChange={(event) => change(event.target.value)} />
                <datalist id={groupOptionsId}>{options.map((option) => <option key={option} value={option} />)}</datalist>
              </div>;
            }
            const labelText = `${label}${field.required ? " *" : ""}`;
            if (options) return <Choice key={field.key} label={label} value={value} options={options} onChange={change}
              placeholder={options.length ? "Selecciona una opción" : "Sin opciones disponibles"} required={field.required}
              disabled={field.key === "segment" && values.measurement !== "people"} />;
            if (field.type === "note") return <label key={field.key} className="field registry-form-wide"><span className="field-label">{labelText}</span>
              <textarea className="field-control field-textarea" name={field.key} value={value} required={field.required} maxLength={3000} onChange={(event) => change(event.target.value)} />
            </label>;
            const number = ["integer", "decimal"].includes(field.type);
            const formatAmount = field.type === "money";
            if (formatAmount) return <MoneyField key={field.key} name={field.key} label={labelText}
              value={value} required={field.required} onChange={change} />;
            return <FormField key={field.key} name={field.key} label={labelText}
              type={number ? "number" : field.type}
              inputMode={field.type === "decimal" ? "decimal" : field.type === "integer" ? "numeric" : undefined}
              maxLength={field.type === "email" ? 254 : 200}
              min={number ? field.min ?? 0 : undefined} max={field.max} step={field.type === "decimal" ? "any" : undefined}
              value={value} required={field.required} onChange={(event) => change(event.target.value)} />;
          })}
        </div>
        {section === "Datos generales" && selectedInvestment ? <details className="monitoring-stack">
          <summary>Ver datos de la inversión y el donante</summary>
          <Details items={recordDetails(selectedInvestment, workspace)} />
          {selectedProvider ? <Details items={recordDetails(selectedProvider, workspace)} /> : null}
        </details> : null}
      </fieldset>)}
      {personForm && !extraReturn ? <fieldset>
        <legend>Proyectos extras</legend>
        <Choice label="Vincular con una actividad extra (opcional)" value={String(values.extraActivityId ?? "")}
          options={(activityOptions ?? []).map((row) => ({ value: row.id,
            label: [row.activityCode, row.activityDate.slice(0, 10), row.project.name, row.topic].filter(Boolean).join(" · ") }))}
          placeholder={activityOptions ? activityOptions.length ? "Sin actividad extra" : "Sin actividades extras disponibles" : "Cargando actividades extras"}
          disabled={!activityOptions?.length} onChange={(extraActivityId) => setValues((current) => ({ ...current, extraActivityId }))} />
      </fieldset> : null}
      {activityOptionsError ? <Notice tone="error" title="No se pudieron cargar las actividades extras" announce>{activityOptionsError}</Notice> : null}
      {extraReturn && query.borrador && activityDraft === null ? <Notice tone="error" title="Borrador no disponible" announce>Vuelve al registro de actividades extras y abre de nuevo el formulario de persona.</Notice> : null}
      {activityDraft ? <p className="field-helper">La ficha se añadirá a la selección de {activityDraft.organization} cuando regreses a la actividad.</p> : null}
      <div className="action-row">
        <Button type="submit" loading={saving} disabled={Boolean(extraReturn && !draftOrganizationId)}>{savedActivity ? "Finalizar" : "Guardar"}</Button>
        {canRepeat ? <button className="button button-secondary" type="submit" data-repeat="true" disabled={saving}>{kind === "gag-activity" ? "Agregar otra actividad emblemática" : kind === "rse-project" ? "Agregar otro proyecto" : "Agregar otra persona"}</button> : null}
        <Link href={extraReturn ?? afterCancel ?? destination} className="button button-secondary">{savedActivity ? "Salir del registro" : "Cancelar"}</Link>
      </div>
    </form>
    {formErrorDialog}
    <ConfirmationDialog open={Boolean(conflict)} title={kind === "rse-activity" ? "Fondos insuficientes" : "No se pudo guardar el monto"} description={conflict}
      confirmLabel="Volver al formulario" cancelLabel={null} onCancel={() => setConflict("")} onConfirm={() => setConflict("")} />
  </section>;
}
