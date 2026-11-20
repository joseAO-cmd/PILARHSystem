"use client";

import { useEffect, useMemo, useState } from "react";
import { FormField } from "@/components/ui/FormField";
type Coordinate = number[];
type Feature = { properties: { shapeName: string; departmentName?: string }; geometry: { type: "Polygon" | "MultiPolygon"; coordinates: Coordinate[][] | Coordinate[][][] } };
type Collection = { features: Feature[] };
type Props = { department: string; municipality: string; onDepartmentChange(value: string): void; onMunicipalityChange(value: string): void; prefix: string; municipalityAsText?: boolean };

function rings(feature: Feature): Coordinate[][] {
  const coordinates = feature.geometry.coordinates;
  return feature.geometry.type === "Polygon" ? coordinates as Coordinate[][] : (coordinates as Coordinate[][][]).flat();
}
function representative(feature: Feature): Coordinate {
  const ring = rings(feature).sort((a, b) => b.length - a.length)[0] ?? [];
  return ring.reduce((sum, point) => [sum[0] + point[0] / Math.max(1, ring.length), sum[1] + point[1] / Math.max(1, ring.length)], [0, 0]);
}
function contains(ring: Coordinate[], [x, y]: Coordinate) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function HondurasLocationFields({ department, municipality, onDepartmentChange, onMunicipalityChange, prefix, municipalityAsText = false }: Props) {
  const [departments, setDepartments] = useState<Collection | null>(null);
  const [municipalities, setMunicipalities] = useState<Collection | null>(null);
  useEffect(() => { let live = true; void Promise.all([fetch("/maps/honduras-departments.geojson").then((r) => { if (!r.ok) throw new Error("No se cargó el GeoJSON de departamentos."); return r.json() as Promise<Collection>; }), municipalityAsText ? Promise.resolve(null) : fetch("/maps/honduras-municipalities.geojson").then((r) => { if (!r.ok) throw new Error("No se cargó el GeoJSON de municipios."); return r.json() as Promise<Collection>; })]).then(([d, m]) => { if (live) { setDepartments(d); setMunicipalities(m); } }).catch(() => undefined); return () => { live = false; }; }, [municipalityAsText]);
  const options = useMemo(() => {
    if (!department || !departments || !municipalities) return [];
    const chosen = departments.features.find((feature) => feature.properties.shapeName.localeCompare(department, "es-HN", { sensitivity: "base" }) === 0);
    if (!chosen) return [];
    const parent = (feature: Feature) => {
      const point = representative(feature);
      const exact = departments.features.find((candidate) => rings(candidate).some((ring) => contains(ring, point)));
      if (exact) return exact.properties.shapeName;
      const boundary = rings(feature).sort((a, b) => b.length - a.length)[0] ?? [];
      const ranked = departments.features.map((candidate) => ({ candidate, score: boundary.reduce((sum, vertex) => sum + (rings(candidate).some((ring) => contains(ring, vertex)) ? 1 : 0), 0) })).sort((a, b) => b.score - a.score);
      return ranked[0]?.score ? ranked[0].candidate.properties.shapeName : "";
    };
    return municipalities.features.filter((feature) => parent(feature).localeCompare(chosen.properties.shapeName, "es-HN", { sensitivity: "base" }) === 0).map((feature) => feature.properties.shapeName).sort((a, b) => a.localeCompare(b, "es-HN"));
  }, [department, departments, municipalities]);
  return <>
    <div className="field"><label className="field-label" htmlFor={`${prefix}-department`}>Departamento</label><select id={`${prefix}-department`} className="field-control" value={department} onChange={(event) => { onDepartmentChange(event.target.value); if (!municipalityAsText) onMunicipalityChange(""); }}><option value="">Selecciona un departamento</option>{department && !departments?.features.some((feature) => feature.properties.shapeName.localeCompare(department, "es-HN", { sensitivity: "base" }) === 0) ? <option value={department}>{department} · ubicación guardada</option> : null}{(departments?.features ?? []).map((feature) => <option key={feature.properties.shapeName}>{feature.properties.shapeName}</option>)}</select></div>
    {municipalityAsText ? (
      <FormField id={`${prefix}-municipality`} name="municipality" label="Municipio" type="text" maxLength={120}
        value={municipality} onChange={(event) => onMunicipalityChange(event.target.value)} />
    ) : <div className="field"><label className="field-label" htmlFor={`${prefix}-municipality`}>Municipio</label><select id={`${prefix}-municipality`} className="field-control" value={municipality} disabled={!department} onChange={(event) => onMunicipalityChange(event.target.value)}><option value="">{department ? "Selecciona un municipio" : "Primero selecciona un departamento"}</option>{options.map((name) => <option key={name}>{name}</option>)}{municipality && !options.some((name) => name.localeCompare(municipality, "es-HN", { sensitivity: "base" }) === 0) ? <option value={municipality}>{municipality}</option> : null}</select></div>}
  </>;
}
