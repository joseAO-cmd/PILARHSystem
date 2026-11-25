import { useMemo, type Dispatch, type SetStateAction } from "react";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { HondurasLocationFields } from "@/components/registry/HondurasLocationFields";
import type { ActivityRow, CatalogItem, Indicator, Project, RosterGroupOption } from "@/lib/registry-api";

export type ActivityForm = { projectId: string; rosterGroupId: string; indicatorIds: string[]; activityDate: string; startTime: string; endTime: string; leadTechnician: string; fieldTechnicians: string; typeCatalogId: string; component: string; result: string; operationalPlanActivity: string; thematicArea: string; topic: string; subtopic: string; modalityCatalogId: string; methodology: string; department: string; municipality: string; village: string; hamlet: string; community: string; microbasin: string; latitude: string; longitude: string; objective: string; description: string; observations: string; recordingResponsible: string; status: "draft" | "active"; assignedUserIds: string[] };

type Props = {
  form: ActivityForm;
  setForm: Dispatch<SetStateAction<ActivityForm>>;
  projects: Array<Pick<Project, "id" | "name" | "code">>;
  types: CatalogItem[];
  modalities: CatalogItem[];
  indicators: Indicator[];
  rosterGroups: RosterGroupOption[];
  showRoster: boolean;
  editing: ActivityRow | null;
  onRosterGroupChange: (rosterGroupId: string) => void;
  openIndicatorPicker: () => void;
};

export function ActivityFormFields({ form, setForm, projects, types, modalities, indicators, rosterGroups, showRoster, editing, onRosterGroupChange, openIndicatorPicker }: Props) {
  const organizationOptions = useMemo(() => rosterGroups
    .map(({ id, opinionName, recordId }) => ({ id, label: opinionName ?? recordId }))
    .sort((a, b) => a.label.localeCompare(b.label, "es-HN")), [rosterGroups]);

  return (
    <>
      <details open className="registry-form-section registry-form-wide"><summary>Identificación</summary><div className="registry-form-grid registry-form-section-content">
        <div className="field"><label className="field-label" htmlFor="activity-project">Proyecto</label><select id="activity-project" className="field-control" required value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })}><option value="">Selecciona un proyecto</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.code ? `${project.code} · ` : ""}{project.name}</option>)}</select></div>
        <FormField label="Fecha de actividad" type="date" name="activity-date" required value={form.activityDate} onChange={(event) => setForm({ ...form, activityDate: event.target.value })} />
        <FormField label="Hora de inicio" type="time" name="activity-start" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} />
        <FormField label="Hora de finalización" type="time" name="activity-end" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} />
        <FormField label="Técnico principal" name="activity-lead" maxLength={255} required value={form.leadTechnician} onChange={(event) => setForm({ ...form, leadTechnician: event.target.value })} />
        <FormField label="Técnicos de campo" name="activity-technicians" maxLength={2000} value={form.fieldTechnicians} onChange={(event) => setForm({ ...form, fieldTechnicians: event.target.value })} />
      </div></details>
      <details className="registry-form-section registry-form-wide"><summary>Clasificación</summary><div className="registry-form-grid registry-form-section-content">
        <div className="field"><label htmlFor="activity-type" className="field-label">Tipo de actividad</label><select id="activity-type" className="field-control" value={form.typeCatalogId} onChange={(event) => setForm({ ...form, typeCatalogId: event.target.value })}><option value="">Sin especificar</option>{types.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        {showRoster ? <div className="field"><label htmlFor="activity-roster-group" className="field-label">Organización</label><select id="activity-roster-group" className="field-control" required value={form.rosterGroupId} onChange={(event) => onRosterGroupChange(event.target.value)}><option value="">Selecciona una organización</option>{organizationOptions.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}</select><span className="field-helper">Selecciona la organización para cargar su lista de personas.</span></div> : null}
        <div className="field"><label htmlFor="activity-modality" className="field-label">Modalidad</label><select id="activity-modality" className="field-control" value={form.modalityCatalogId} onChange={(event) => setForm({ ...form, modalityCatalogId: event.target.value })}><option value="">Sin especificar</option>{modalities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        {indicators.length ? <div className="field"><span className="field-label">Indicador asociado</span><Button type="button" variant="secondary" onClick={openIndicatorPicker}>Mostrar indicadores{form.indicatorIds.length ? ` · ${form.indicatorIds.length} seleccionados` : ""}</Button></div> : null}
        <FormField label="Componente" name="activity-component" maxLength={255} value={form.component} onChange={(event) => setForm({ ...form, component: event.target.value })} />
        <FormField label="Resultado" name="activity-result" maxLength={255} value={form.result} onChange={(event) => setForm({ ...form, result: event.target.value })} />
        <FormField label="Actividad del POA" name="activity-poa" maxLength={255} value={form.operationalPlanActivity} onChange={(event) => setForm({ ...form, operationalPlanActivity: event.target.value })} />
        <FormField label="Área temática" name="activity-thematic-area" maxLength={255} value={form.thematicArea} onChange={(event) => setForm({ ...form, thematicArea: event.target.value })} />
        <FormField label="Tema" name="activity-topic" maxLength={255} value={form.topic} onChange={(event) => setForm({ ...form, topic: event.target.value })} />
        <FormField label="Subtema" name="activity-subtopic" maxLength={255} value={form.subtopic} onChange={(event) => setForm({ ...form, subtopic: event.target.value })} />
        <FormField label="Metodología" name="activity-methodology" maxLength={255} value={form.methodology} onChange={(event) => setForm({ ...form, methodology: event.target.value })} />
      </div></details>
      <details className="registry-form-section registry-form-wide"><summary>Ubicación</summary><div className="registry-form-grid registry-form-section-content">
        <HondurasLocationFields prefix="activity" municipalityAsText department={form.department} municipality={form.municipality} onDepartmentChange={(department) => setForm((current) => ({ ...current, department }))} onMunicipalityChange={(municipality) => setForm((current) => ({ ...current, municipality }))} />
        <FormField label="Aldea" name="activity-village" maxLength={120} value={form.village} onChange={(event) => setForm({ ...form, village: event.target.value })} />
        <FormField label="Caserío" name="activity-hamlet" maxLength={120} value={form.hamlet} onChange={(event) => setForm({ ...form, hamlet: event.target.value })} />
        <FormField label="Comunidad" name="activity-community" maxLength={120} value={form.community} onChange={(event) => setForm({ ...form, community: event.target.value })} />
        <FormField label="Microcuenca" name="activity-microbasin" maxLength={120} value={form.microbasin} onChange={(event) => setForm({ ...form, microbasin: event.target.value })} />
        <FormField label="Latitud" name="activity-latitude" type="number" step="0.000001" min={-90} max={90} value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} />
        <FormField label="Longitud" name="activity-longitude" type="number" step="0.000001" min={-180} max={180} value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} />
      </div></details>
      <details className="registry-form-section registry-form-wide"><summary>Objetivo y Descripción</summary><div className="registry-form-grid registry-form-section-content">
        <label className="field"><span className="field-label">Objetivo</span><textarea className="field-control field-textarea" maxLength={10000} value={form.objective} onChange={(event) => setForm({ ...form, objective: event.target.value })} /></label>
        <label className="field"><span className="field-label">Descripción</span><textarea className="field-control field-textarea" maxLength={30000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
        <label className="field registry-form-wide"><span className="field-label">Observaciones</span><textarea className="field-control field-textarea" maxLength={10000} value={form.observations} onChange={(event) => setForm({ ...form, observations: event.target.value })} /></label>
      </div></details>
      <details className="registry-form-section registry-form-wide"><summary>Estado y Control</summary><div className="registry-form-grid registry-form-section-content">
        <div className="field"><label className="field-label" htmlFor="activity-status">Estado</label>{editing ? <div className="field-control" id="activity-status" aria-readonly="true">{editing.status === "active" ? "Publicada" : editing.status === "draft" ? "Borrador" : "Anulada"}</div> : <select id="activity-status" className="field-control" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as "draft" | "active" })}><option value="draft">Borrador</option><option value="active">Activa</option></select>}</div>
        <FormField label="Responsable del registro" name="activity-recording-responsible" maxLength={255} value={form.recordingResponsible} onChange={(event) => setForm({ ...form, recordingResponsible: event.target.value })} helperText="Si se deja vacío, se registra el correo de tu sesión." />
      </div></details>
    </>
  );
}
