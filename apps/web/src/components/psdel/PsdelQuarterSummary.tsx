"use client";

import { useEffect, useState } from "react";
import { RegistryHeader } from "@/components/registry/RegistryAccess";
import { ReportExportActions } from "@/components/registry/ReportExportActions";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { usePsdelSessionGate } from "./usePsdelSessionGate";
import { psdelApi } from "@/lib/psdel-api";

const indicators = [
  ["newGags", "GAG formados en el trimestre"], ["totalGags", "Total acumulado de GAG"], ["gagCount", "GAG con informe"], ["retired", "GAG desintegrados en el trimestre"],
  ["women", "Total de mujeres"], ["girls", "Total de niñas"], ["boys", "Total de niños"],
  ["weeklyQuota", "Promedio de ahorro semanal"], ["savingsQuarter", "Ahorro del trimestre"],
  ["savings", "Ahorro acumulado"], ["loansQuarter", "Préstamos del trimestre"],
  ["loans", "Préstamos acumulados"], ["ratio", "Relación préstamo / ahorro"], ["capital", "Capital total"],
  ["gagBusinesses", "Negocios exitosos de las integrantes de GAG"],
  ["gagPositives", "Aspectos positivos y actividades de GAG"], ["gagChallenges", "Retos de GAG"],
  ["newPgags", "PGAG formadas en el trimestre"], ["pgags", "PGAG acumuladas con fecha de creación"],
  ["linkedGags", "GAG vinculados a PGAG en el trimestre"],
  ["pgagIncome", "Ingresos de PGAG del trimestre"], ["pgagCumulative", "Ingresos acumulados de PGAG"],
  ["pgagCapital", "Capital de PGAG (ingresos menos egresos)"], ["investments", "Inversiones rentables"],
  ["challenges", "Retos de PGAG"], ["positives", "Aspectos positivos y actividades de PGAG"],
] as const;

export function PsdelQuarterSummary() {
  const { gate, session, generalAnalysis } = usePsdelSessionGate(undefined, true);
  const allowed = generalAnalysis || (session.status === "authenticated" && session.user.role === "administrador" && session.user.area === "PSDEL");
  const [year, setYear] = useState("");
  const [data, setData] = useState<Awaited<ReturnType<typeof psdelApi.quarterSummary>>>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    setError("");
    void psdelApi.quarterSummary(year).then((result) => { if (active) setData(result); })
      .catch((cause: Error) => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [allowed, year]);
  if (gate) return gate;
  if (!allowed) return <Notice tone="error" title="Acceso restringido">Esta sección requiere el rol de coordinador PSDEL.</Notice>;
  const quarters = ["I trimestre", "II trimestre", "III trimestre", "IV trimestre"];
  const rows = data ? indicators.map(([key, label]) => ({ key, label, values: data.items.map((item) => item[key]) })) : [];
  const csv = [["Indicador", ...quarters], ...rows.map(({ label, values }) => [label, ...values])]
    .map((row) => row.map((value) => `"${(typeof value === "string" && /^[\s\u0000-\u001f]*[=+@-]/.test(value) ? `'${value}` : String(value ?? "")).replaceAll('"', '""')}"`).join(",")).join("\r\n");
  return <div className="registry-workspace">
    <RegistryHeader eyebrow="Análisis · PSDEL" title="Informe 84031 GAG" description="Resultados de GAG y PGAG por trimestre" area="PSDEL" />
    {error ? <Notice tone="error" title="No se pudo cargar el informe" announce>{error}</Notice> : null}
    {data ? <section className="panel">
      <div className="registry-list-heading">
        <label className="field no-print"><span className="field-label">Año</span><select className="field-control" value={year || data.year} onChange={(event) => setYear(event.target.value)}>
          {[...new Set([data.year, ...data.years])].map((value) => <option key={value} value={value}>{value}</option>)}
        </select></label>
        <ReportExportActions printDataset csvContent={csv} fileBaseName={`psdel-informe-84031-${data.year}`} sheetName={`Informe 84031 GAG · ${data.year}`} />
      </div>
      <DataTable caption={`Informe trimestral ${data.year}`} rows={rows} rowKey={(row) => row.key} emptyMessage="Sin datos trimestrales." columns={[
        { key: "label", header: "Indicador" },
        ...quarters.map((header, index) => ({ key: header, header, render: (row: (typeof rows)[number]) => typeof row.values[index] === "number" ? row.values[index].toLocaleString("es-HN", { maximumFractionDigits: 4 }) : row.values[index] || "—" })),
      ]} />
      <p>GAG vinculados a PGAG: {data.memberships.toLocaleString("es-HN")}</p>
    </section> : !error ? <p role="status">Cargando informe.</p> : null}
  </div>;
}
