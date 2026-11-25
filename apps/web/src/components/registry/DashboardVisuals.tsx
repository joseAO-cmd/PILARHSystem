"use client";

import { useEffect, useMemo, useState } from "react";
import type { AnalysisDashboard } from "@/lib/registry-api";
import { Button } from "@/components/ui/Button";

type Point = { label: string; value: number };
type Position = number[];
type Geometry = { type: "Polygon" | "MultiPolygon"; coordinates: Position[][] | Position[][][] };
type Feature = { properties: { shapeName: string; shapeType?: string; departmentName?: string }; geometry: Geometry };
type Collection = { features: Feature[] };
type LocationRow = { department: string; municipality: string; activities: number };

function normalizeLocation(value: string) { return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("es-HN"); }
function polygons(feature: Feature): Position[][][] { return feature.geometry.type === "Polygon" ? [feature.geometry.coordinates as Position[][]] : feature.geometry.coordinates as Position[][][]; }
function representative(feature: Feature): Position {
  const ring = polygons(feature).flat().sort((a, b) => b.length - a.length)[0] ?? [];
  return ring.reduce((sum, point) => [sum[0] + point[0] / Math.max(1, ring.length), sum[1] + point[1] / Math.max(1, ring.length)], [0, 0]);
}
function contains(ring: Position[], [x, y]: Position) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function featureParent(municipality: Feature, departments: Feature[]): string {
  const point = representative(municipality);
  const parent = departments.find((department) => polygons(department).some((polygon) => contains(polygon[0] ?? [], point)));
  if (parent) return parent.properties.shapeName;
  const ring = polygons(municipality).flat().sort((a, b) => b.length - a.length)[0] ?? [];
  const ranked = departments.map((department) => ({ department, score: ring.reduce((sum, vertex) => sum + (polygons(department).some((polygon) => contains(polygon[0] ?? [], vertex)) ? 1 : 0), 0) })).sort((a, b) => b.score - a.score);
  return ranked[0]?.score ? ranked[0].department.properties.shapeName : "";
}
function mapProjection(features: Feature[]) {
  const points = features.flatMap((feature) => polygons(feature).flat(2));
  const minX = Math.min(...points.map((point) => point[0])); const maxX = Math.max(...points.map((point) => point[0]));
  const minY = Math.min(...points.map((point) => point[1])); const maxY = Math.max(...points.map((point) => point[1]));
  const scale = Math.min(720 / Math.max(0.0001, maxX - minX), 440 / Math.max(0.0001, maxY - minY));
  const width = (maxX - minX) * scale; const height = (maxY - minY) * scale;
  return (point: Position) => [40 + (800 - 80 - width) / 2 + (point[0] - minX) * scale, 40 + (520 - 80 - height) / 2 + (maxY - point[1]) * scale];
}
function pathFor(feature: Feature, project: (point: Position) => number[]) {
  return polygons(feature).map((polygon) => polygon.map((ring) => `${ring.map((point, index) => { const [x, y] = project(point); return `${index ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`; }).join(" ")} Z`).join(" ")).join(" ");
}

export function BarChart({ title, points, limit = 12 }: { title: string; points: Point[]; limit?: number }) {
  const data = points.slice(0, limit); const maximum = Math.max(1, ...data.map((point) => point.value));
  return <section className="panel dashboard-chart"><h2 className="panel-heading">{title}</h2>{data.length ? <div className="dashboard-bars" role="img" aria-label={`${title}: ${data.map((point) => `${point.label}, ${point.value}`).join("; ")}`}>
    {data.map((point, index) => <div className="dashboard-bar-row" key={`${point.label}-${index}`}><span title={point.label}>{point.label}</span><span className="dashboard-bar-track"><span style={{ width: `${Math.max(2, point.value / maximum * 100)}%` }} /></span><strong>{point.value.toLocaleString("es-HN")}</strong></div>)}
  </div> : <p className="panel-description">Sin datos para los filtros actuales.</p>}</section>;
}

function ColumnChart({ title, points }: { title: string; points: Point[] }) {
  const data = points.slice(0, 10); const max = Math.max(1, ...data.map((point) => point.value));
  return <section className="panel dashboard-chart"><h2 className="panel-heading">{title}</h2>{data.length ? <div className="dashboard-columns" style={{ gridTemplateColumns: `repeat(${data.length}, minmax(2.5rem, 6rem))` }} role="img" aria-label={`${title}: ${data.map((point) => `${point.label}, ${point.value}`).join("; ")}`}>{data.map((point, index) => <div className="dashboard-column-item" key={`${point.label}-${index}`}><strong>{point.value.toLocaleString("es-HN")}</strong><span className="dashboard-column-track"><span style={{ height: `${Math.max(3, point.value / max * 100)}%` }} /></span><span title={point.label}>{point.label}</span></div>)}</div> : <p className="panel-description">Sin datos para los filtros actuales.</p>}</section>;
}

function TrendChart({ title, points, cumulative = false }: { title: string; points: Point[]; cumulative?: boolean }) {
  let total = 0; const data = points.map((point) => ({ ...point, value: cumulative ? (total += point.value) : point.value })); const max = Math.max(1, ...data.map((point) => point.value));
  const coords = data.map((point, index) => `${data.length < 2 ? 400 : 30 + index * 740 / (data.length - 1)},${270 - point.value / max * 230}`).join(" ");
  return <section className="panel dashboard-chart"><h2 className="panel-heading">{title}</h2>{data.length ? <><svg className="dashboard-trend" viewBox="0 0 800 320" role="img" aria-label={`${title}: ${data.map((point) => `${point.label}, ${point.value}`).join("; ")}`}><line x1="30" y1="270" x2="770" y2="270" /><polyline points={coords} /><g>{data.map((point, index) => <circle key={`${point.label}-${index}`} cx={data.length < 2 ? 400 : 30 + index * 740 / (data.length - 1)} cy={270 - point.value / max * 230} r="4"><title>{`${point.label}: ${point.value}`}</title></circle>)}</g></svg><div className="dashboard-trend-labels">{data.map((point, index) => <span key={`${point.label}-${index}`}>{point.label}</span>)}</div></> : <p className="panel-description">Sin datos para los filtros actuales.</p>}</section>;
}

function AdministrativeMap({ title, noun, rows, features, departments, tone, total }: { title: string; noun: string; rows: LocationRow[]; features: Feature[]; departments: Feature[]; tone: "blue" | "green"; total: number }) {
  const [department, setDepartment] = useState(""); const [municipality, setMunicipality] = useState("");
  const departmentFeatures = departments;
  const municipalityFeatures = useMemo(() => features.filter((feature) => normalizeLocation(feature.properties.departmentName ?? "") === normalizeLocation(department)), [features, department]);
  const level = department ? "municipality" : "department";
  const visibleFeatures = level === "department" ? departmentFeatures : municipalityFeatures;
  const projection = useMemo(() => mapProjection(visibleFeatures), [visibleFeatures]);
  const departmentRows = new Map<string, number>(); const municipalityRows = new Map<string, number>();
  const validDepartments = new Set(departments.map((feature) => normalizeLocation(feature.properties.shapeName)));
  const validMunicipalities = new Set(features.map((feature) => `${normalizeLocation(feature.properties.departmentName ?? "")}|${normalizeLocation(feature.properties.shapeName)}`));
  for (const row of rows) {
    const depKey = normalizeLocation(row.department); const munKey = `${depKey}|${normalizeLocation(row.municipality)}`;
    if (!row.department || row.department.startsWith("Sin ")) continue;
    if (!validDepartments.has(depKey)) continue;
    departmentRows.set(depKey, (departmentRows.get(depKey) ?? 0) + row.activities);
    if (!row.municipality || row.municipality.startsWith("Sin ")) continue;
    if (!validMunicipalities.has(munKey)) continue;
    municipalityRows.set(munKey, (municipalityRows.get(munKey) ?? 0) + row.activities);
  }
  const mappedDepartmentCount = departments.filter((feature) => (departmentRows.get(normalizeLocation(feature.properties.shapeName)) ?? 0) > 0).length;
  const mappedMunicipalityCount = features.filter((feature) => (municipalityRows.get(`${normalizeLocation(feature.properties.departmentName ?? "")}|${normalizeLocation(feature.properties.shapeName)}`) ?? 0) > 0).length;
  const visibleCount = (feature: Feature) => level === "department"
    ? departmentRows.get(normalizeLocation(feature.properties.shapeName)) ?? 0
    : municipalityRows.get(`${normalizeLocation(department)}|${normalizeLocation(feature.properties.shapeName)}`) ?? 0;
  const maximum = Math.max(1, ...visibleFeatures.map(visibleCount));
  const mappedInDepartment = municipalityFeatures.filter((feature) => visibleCount(feature) > 0).length;
  const departmentTotal = visibleFeatures.reduce((sum, feature) => sum + visibleCount(feature), 0);
  const chooseDepartment = (name: string) => { setDepartment(name); setMunicipality(""); };
  const selectedFeature = level === "municipality" ? municipalityFeatures.find((feature) => normalizeLocation(feature.properties.shapeName) === normalizeLocation(municipality)) : departmentFeatures.find((feature) => normalizeLocation(feature.properties.shapeName) === normalizeLocation(department));
  const selectedValue = selectedFeature ? visibleCount(selectedFeature) : 0;
  const inGeoJson = level === "department" ? mappedDepartmentCount : mappedMunicipalityCount;
  const totalGeoJson = level === "department" ? departmentFeatures.length : features.length;
  return <section className={`panel administrative-map administrative-map-${tone}`}>
    <div className="registry-list-heading"><div><h2 className="panel-heading">{title}</h2><p className="panel-description no-print">{noun} por departamento y municipio; elige un departamento para abrir su detalle municipal.</p></div><span className="status-badge">{level === "department" ? "Nivel departamento" : "Nivel municipio"}</span></div>
    <div className="administrative-map-summary" aria-live="polite"><strong>{inGeoJson} de {totalGeoJson}</strong><span>{level === "department" ? "departamentos con datos" : "municipios con datos en Honduras"}</span><span className="administrative-map-summary-total">{total.toLocaleString("es-HN")} {noun} en el filtro</span></div>
    <div className="administrative-map-layout">
      <div className="administrative-map-canvas-wrap">
        {visibleFeatures.length ? <svg className="administrative-map-svg" viewBox="0 0 800 520" role="group" aria-label={`${title}, nivel ${level === "department" ? "departamento" : "municipio"}`}>
          {visibleFeatures.map((feature, index) => { const value = visibleCount(feature); const name = feature.properties.shapeName; const isSelected = normalizeLocation(level === "department" ? department : municipality) === normalizeLocation(name); return <path key={`${feature.properties.shapeType ?? level}-${name}-${index}`} d={pathFor(feature, projection)} className={isSelected ? "is-selected" : ""} style={{ opacity: value ? 0.32 + value / maximum * 0.68 : 0.16 }} fillRule="evenodd" role="button" tabIndex={0} aria-label={`${level === "department" ? "Departamento" : "Municipio"} ${name}: ${value.toLocaleString("es-HN")} ${noun}${value ? " con datos" : ", sin datos"}`} onClick={() => level === "department" ? chooseDepartment(isSelected ? "" : name) : setMunicipality(isSelected ? "" : name)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); level === "department" ? chooseDepartment(isSelected ? "" : name) : setMunicipality(isSelected ? "" : name); } }}><title>{`${level === "department" ? "Departamento" : "Municipio"} · ${name} · ${value.toLocaleString("es-HN")} ${noun}`}</title></path>; })}
        </svg> : <p className="panel-description">No hay límites municipales disponibles para este departamento.</p>}
      </div>
      <aside className="administrative-map-detail" aria-live="polite">
        <div className="administrative-map-controls"><label className="field"><span className="field-label">Departamento</span><select className="field-control" value={department} onChange={(event) => chooseDepartment(event.target.value)}><option value="">Todos los departamentos</option>{departmentFeatures.map((feature) => <option key={feature.properties.shapeName} value={feature.properties.shapeName}>{feature.properties.shapeName}</option>)}</select></label>
          {department ? <label className="field"><span className="field-label">Municipio</span><select className="field-control" value={municipality} onChange={(event) => setMunicipality(event.target.value)}><option value="">Todos los municipios</option>{municipalityFeatures.map((feature) => <option key={feature.properties.shapeName} value={feature.properties.shapeName}>{feature.properties.shapeName}</option>)}</select></label> : null}</div>
        {department ? <button type="button" className="button button-secondary" onClick={() => chooseDepartment("")}>← Ver todos los departamentos</button> : null}
        <h3>{municipality || department || "Honduras"}</h3>
        {selectedFeature ? <p><strong>{selectedValue.toLocaleString("es-HN")}</strong> {noun}{selectedValue ? " registrados" : " registrados aún"}</p> : <p>{level === "department" ? `${mappedDepartmentCount} de ${departmentFeatures.length} departamentos tienen registros.` : `${mappedInDepartment} de ${municipalityFeatures.length} municipios de ${department} tienen registros.`}</p>}
        {level === "municipality" ? <p className="panel-description">Cobertura en este departamento: {mappedInDepartment} de {municipalityFeatures.length} municipios.</p> : <p className="panel-description">Cobertura nacional: {mappedDepartmentCount} de {departmentFeatures.length} departamentos y {mappedMunicipalityCount} de {features.length} municipios.</p>}
        <div className="administrative-map-legend"><span><i className="has-data" />Con registros</span><span><i />Sin registros</span></div>
      </aside>
    </div>
    {department ? <p className="administrative-map-total">{departmentTotal.toLocaleString("es-HN")} {noun} geolocalizados en {department} · {mappedInDepartment} municipios con datos de {municipalityFeatures.length}</p> : null}
  </section>;
}

export function HondurasActivityMaps({ byLocation, byPeople }: { byLocation: LocationRow[]; byPeople: LocationRow[] }) {
  const [boundaries, setBoundaries] = useState<{ departments: Feature[]; municipalities: Feature[] }>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function readBoundaries(layer: "departments" | "municipalities"): Promise<Collection> {
      const response = await fetch(`/maps/honduras-${layer}.geojson`, { signal: controller.signal });
      if (!response.ok) throw new Error("No se pudo cargar la cartografía de Honduras.");
      return response.json() as Promise<Collection>;
    }
    void Promise.all([readBoundaries("departments"), readBoundaries("municipalities")])
      .then(([{ features: departments }, { features: municipalities }]) => {
        if (controller.signal.aborted) return;
        if (departments.length !== 18 || municipalities.length !== 298) throw new Error("La cartografía de Honduras está incompleta.");
        setBoundaries({
          departments,
          municipalities: municipalities.map((feature) => ({
            ...feature,
            properties: { ...feature.properties, departmentName: featureParent(feature, departments) },
          })),
        });
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt]);
  if (error) return <section className="panel">
    <h2 className="panel-heading">Mapas geográficos no disponibles</h2>
    <p className="panel-description" role="status">No se pudieron cargar los límites de Honduras. Los conteos y gráficos siguen disponibles.</p>
    <div className="action-row"><Button variant="secondary" onClick={() => { setError(false); setAttempt((current) => current + 1); }}>Reintentar carga de mapas</Button></div>
  </section>;
  if (!boundaries) return <section className="panel" role="status"><h2 className="panel-heading">Cargando mapas de Honduras</h2><p className="panel-description">Se están verificando los 18 departamentos y los límites municipales.</p></section>;
  const { departments, municipalities } = boundaries;
  const activityTotal = byLocation.reduce((sum, row) => sum + row.activities, 0); const peopleTotal = byPeople.reduce((sum, row) => sum + row.activities, 0);
  return <div className="dashboard-map-grid"><AdministrativeMap title="Ubicación de actividades" noun="actividades" rows={byLocation} features={municipalities} departments={departments} tone="blue" total={activityTotal} /><AdministrativeMap title="Ubicación de personas" noun="personas únicas" rows={byPeople} features={municipalities} departments={departments} tone="green" total={peopleTotal} /></div>;
}

export function DashboardVisuals({ data }: { data: AnalysisDashboard }) {
  const charts = data.charts;
  const monthly = charts.byMonth.map((point) => ({ ...point, label: new Date(`${point.label}-01T00:00:00`).toLocaleDateString("es-HN", { month: "short", year: "2-digit" }) }));
  return <><HondurasActivityMaps byLocation={data.byLocation} byPeople={data.byPeopleLocation} /><div className="dashboard-chart-grid"><div className="dashboard-chart-page"><BarChart title="Participantes por sexo" points={charts.bySex} /><BarChart title="Participantes por grupo de edad" points={charts.byAge} /><BarChart title="Personas por municipio" points={charts.byMunicipality} limit={10} /><TrendChart title="Actividades por mes" points={monthly} /><TrendChart title="Evolución acumulada de actividades" points={monthly} cumulative /></div><div className="dashboard-chart-page"><ColumnChart title="Actividades por técnico de campo" points={charts.byTechnician} /><BarChart title="Observaciones por actividad" points={charts.observations} limit={10} /><section className="panel dashboard-chart"><h2 className="panel-heading">Avance de indicadores</h2>{charts.indicators.length ? <div className="dashboard-bars">{charts.indicators.map((item) => <div className="dashboard-indicator-row" key={item.id}><div><span>{item.label}</span><strong>{item.value.toLocaleString("es-HN")} / {item.target.toLocaleString("es-HN")} {item.unit}</strong></div><progress max={Math.max(1, item.target)} value={Math.min(item.value, item.target)} aria-label={`${item.label}: ${item.value} de ${item.target} ${item.unit}`} /></div>)}</div> : <p className="panel-description">No hay indicadores activos para mostrar.</p>}</section></div></div></>;
}

export function HondurasDepartmentMap({ title, points }: { title: string; points: Point[] }) {
  const [features, setFeatures] = useState<Feature[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/maps/honduras-departments.geojson", { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Mapa no disponible.");
      const collection: Collection = await response.json();
      setFeatures(collection.features);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  const projection = useMemo(() => features ? mapProjection(features) : null, [features]);
  const values = new Map(points.map(({ label, value }) => [normalizeLocation(label), value]));
  const max = Math.max(1, ...points.map((point) => point.value));
  const [selected, setSelected] = useState("");
  return <section className="panel administrative-map administrative-map-blue monitoring-stack">
    <h3 className="panel-heading">{title}</h3>
    {failed ? <p role="status">No se pudo cargar el mapa de Honduras.</p> : null}
    {features && projection ? <>
      <svg className="administrative-map-svg" viewBox="0 55 800 410" role="group" aria-label={title}>
        {features.map((feature) => {
          const name = feature.properties.shapeName;
          const count = values.get(normalizeLocation(name)) ?? 0;
          return <path key={name} d={pathFor(feature, projection)} fillRule="evenodd" role="button" tabIndex={0}
            className={selected === name ? "is-selected" : undefined} aria-pressed={selected === name}
            style={{ opacity: count ? 0.35 + count / max * 0.65 : 0.21 }} aria-label={`${name}: ${count} registros`}
            onClick={() => setSelected(name)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelected(name); } }}>
            <title>{name}: {count}</title>
          </path>;
        })}
      </svg>
      <p className="field-helper" aria-live="polite">{selected ? `${selected}: ${values.get(normalizeLocation(selected)) ?? 0} registros` : "Selecciona un departamento para ver su total."}</p>
    </> : !failed ? <p role="status">Cargando mapa de Honduras…</p> : null}
    <details><summary>Ver datos por departamento</summary>
      <dl className="monitoring-details">{(features ?? points.map((point) => ({ properties: { shapeName: point.label } }))).map(({ properties: { shapeName } }) =>
        <div key={shapeName}><dt>{shapeName}</dt><dd>{values.get(normalizeLocation(shapeName)) ?? 0}</dd></div>)}</dl>
    </details>
  </section>;
}
