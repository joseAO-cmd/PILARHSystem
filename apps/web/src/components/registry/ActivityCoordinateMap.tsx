"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";

export type ActivityCoordinate = { latitude: number; longitude: number; activities: number };
type Position = [number, number, ...number[]];
type Geometry = { type: "Polygon"; coordinates: Position[][] } | { type: "MultiPolygon"; coordinates: Position[][][] };
type BoundaryFeature = { type: "Feature"; properties: { shapeName: string }; geometry: Geometry };
type BoundaryCollection = { type: "FeatureCollection"; features: BoundaryFeature[] };

function toMapPoint([longitude, latitude]: Position): [number, number] {
  return [60 + ((longitude + 90) / 8) * 700, 45 + ((17 - latitude) / 5) * 305];
}

function featurePaths(feature: BoundaryFeature): string[] {
  const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  return polygons.flatMap((rings) => {
    const path = rings.map((ring) => ring.map((position, index) => {
      const [x, y] = toMapPoint(position);
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    }).join(" ") + " Z").join(" ");
    return [path];
  });
}

export function ActivityCoordinateMap({ points, loading = false }: { points: ActivityCoordinate[]; loading?: boolean }) {
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const [boundaries, setBoundaries] = useState<{ departments: BoundaryCollection; municipalities: BoundaryCollection } | null>(null);
  const boundaryPaths = useMemo(() => boundaries ? {
    departments: boundaries.departments.features.flatMap((feature) => featurePaths(feature)),
    municipalities: boundaries.municipalities.features.flatMap((feature) => featurePaths(feature)),
  } : null, [boundaries]);
  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetch("/maps/honduras-departments.geojson", { cache: "force-cache" }).then((response) => { if (!response.ok) throw new Error("mapa departamental"); return response.json() as Promise<BoundaryCollection>; }),
      fetch("/maps/honduras-municipalities.geojson", { cache: "force-cache" }).then((response) => { if (!response.ok) throw new Error("mapa municipal"); return response.json() as Promise<BoundaryCollection>; }),
    ]).then(([departments, municipalities]) => { if (!cancelled) setBoundaries({ departments, municipalities }); }).catch(() => { if (!cancelled) setBoundaries(null); });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (!expanded) return;
    const handleKey = (event: KeyboardEvent) => { if (event.key === "Escape") setExpanded(false); };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [expanded]);

  return <section className={`panel coordinate-map-panel${expanded ? " is-expanded" : ""}`} aria-labelledby="activity-coordinate-map-title">
    <div className="registry-list-heading"><div><h2 id="activity-coordinate-map-title" className="panel-heading">Actividades con coordenadas</h2><p className="panel-description">Distribución por latitud y longitud registradas. No se muestran actividades sin coordenadas válidas.</p></div>
      <div className="registry-row-actions" aria-label="Controles del mapa"><Button type="button" variant="secondary" aria-label="Acercar" title="Acercar" disabled={zoom >= 2.5} onClick={() => setZoom((value) => Math.min(2.5, value + 0.25))}>+</Button><Button type="button" variant="secondary" aria-label="Alejar" title="Alejar" disabled={zoom <= 1} onClick={() => setZoom((value) => Math.max(1, value - 0.25))}>−</Button><Button type="button" variant="secondary" onClick={() => setZoom(1)}>Restablecer</Button><Button type="button" variant="secondary" onClick={() => setExpanded((value) => !value)}>{expanded ? "Salir de pantalla completa" : "Maximizar"}</Button></div>
    </div>
    {points.length ? <>
      <div className="coordinate-map-viewport" tabIndex={0} aria-label="Gráfico desplazable de actividades por coordenadas">
        <svg className="coordinate-map-svg" viewBox="0 0 800 400" role="img" aria-labelledby="activity-coordinate-map-title activity-coordinate-map-description">
          <desc id="activity-coordinate-map-description">Límites de departamentos y municipios de Honduras. Cada punto representa una ubicación con actividades y su tamaño indica la cantidad.</desc>
          <rect className="coordinate-map-background" x="0" y="0" width="800" height="400" rx="12" />
          <g className="coordinate-map-grid">
            {[0, 1, 2, 3, 4].map((index) => <line key={`v${index}`} x1={80 + index * 160} y1="38" x2={80 + index * 160} y2="350" />)}
            {[0, 1, 2, 3].map((index) => <line key={`h${index}`} x1="60" y1={55 + index * 95} x2="760" y2={55 + index * 95} />)}
          </g>
          <g className="coordinate-map-labels"><text x="62" y="380">−90°</text><text x="710" y="380">−82° longitud</text><text x="12" y="54">17°</text><text x="12" y="350">12° latitud</text></g>
          <g transform={`translate(${-400 * (zoom - 1)} ${-200 * (zoom - 1)}) scale(${zoom})`}>
            {boundaryPaths ? <g className="coordinate-map-municipalities" aria-hidden="true">{boundaryPaths.municipalities.map((path, index) => <path key={`municipality-${index}`} d={path} />)}</g> : null}
            {boundaryPaths ? <g className="coordinate-map-departments" aria-hidden="true">{boundaryPaths.departments.map((path, index) => <path key={`department-${index}`} d={path} />)}</g> : null}
            {points.map((point, index) => {
              const [x, y] = toMapPoint([point.longitude, point.latitude]);
              const radius = Math.min(16, 5 + Math.sqrt(point.activities));
              return <g key={`${point.latitude}-${point.longitude}-${index}`}><circle className="coordinate-map-point" cx={x} cy={y} r={radius}><title>{`${point.activities} actividades · ${point.latitude.toFixed(4)}, ${point.longitude.toFixed(4)}`}</title></circle></g>;
            })}
          </g>
        </svg>
      </div>
      <details className="coordinate-map-data"><summary>Ver ubicaciones y cantidades en tabla</summary><div className="table-scroll-region" tabIndex={0}><table className="data-table"><caption className="sr-only">Actividades agregadas por coordenadas</caption><thead><tr><th scope="col">Latitud</th><th scope="col">Longitud</th><th scope="col">Actividades</th></tr></thead><tbody>{points.map((point, index) => <tr key={`${point.latitude}-${point.longitude}-${index}`}><td data-label="Latitud">{point.latitude.toFixed(5)}</td><td data-label="Longitud">{point.longitude.toFixed(5)}</td><td data-label="Actividades">{point.activities.toLocaleString("es-HN")}</td></tr>)}</tbody></table></div></details>
    </> : <p className="registry-empty-state" role={loading ? "status" : undefined}>{loading ? "Calculando ubicaciones para los filtros actuales…" : "No hay actividades con coordenadas dentro del área de cobertura para estos filtros."}</p>}
  </section>;
}
