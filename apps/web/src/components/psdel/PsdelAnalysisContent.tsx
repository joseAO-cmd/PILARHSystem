"use client";

import { useEffect, useState } from "react";
import { RegistryHeader } from "@/components/registry/RegistryAccess";
import { Notice } from "@/components/ui/Notice";
import { usePsdelSessionGate } from "./usePsdelSessionGate";
import { psdelApi } from "@/lib/psdel-api";

export function PsdelAnalysisContent() {
  const { gate } = usePsdelSessionGate();
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof psdelApi.summary>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void psdelApi.summary().then(setSummary).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "No se pudo cargar el resumen PSDEL.")); }, []);
  if (gate) return gate;
  return <div className="psdel-content">
    <RegistryHeader eyebrow="Análisis · PSDEL" title="Resumen PSDEL" description="Totales calculados directamente desde los registros autorizados de la base PSDEL." area="PSDEL" />
    {error ? <Notice tone="error" title="No se pudo cargar el resumen" announce>{error}</Notice> : null}
    {summary ? <div className="analysis-metrics" aria-label="Resumen de registros PSDEL">
      <article className="metric-card"><h2>GAG activos</h2><p>{summary.gags}</p></article>
      <article className="metric-card"><h2>PGAG</h2><p>{summary.pgags}</p></article>
      <article className="metric-card"><h2>Grupos retirados</h2><p>{summary.retiredGroups}</p></article>
      <article className="metric-card"><h2>Participantes de jornadas</h2><p>{summary.participants}</p></article>
      <article className="metric-card"><h2>Jornadas</h2><p>{summary.sessions}</p></article>
      <article className="metric-card"><h2>Informes trimestrales</h2><p>{summary.quarterReports}</p></article>
    </div> : <p className="panel-description" role="status">Calculando resumen…</p>}
    {summary && !summary.gags && !summary.pgags && !summary.participants && !summary.sessions ? <Notice title="PSDEL está listo para capturar datos">Los archivos fuente aún no se han importado. Puedes empezar registrando grupos y participantes; el resumen se actualizará con los nuevos registros.</Notice> : null}
  </div>;
}
