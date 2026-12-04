"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { extraRegistryApi } from "@/lib/registry-api";

export function ExtraPersonActivityHistory({ personId }: { personId: string }) {
  const [items, setItems] = useState<Awaited<ReturnType<typeof extraRegistryApi.personExtraActivities>>>();
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    void extraRegistryApi.personExtraActivities(personId)
      .then((rows) => { if (current) setItems(rows); })
      .catch((cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : "No se pudieron consultar las participaciones extras."); });
    return () => { current = false; };
  }, [personId]);

  return <section className="panel monitoring-stack" aria-labelledby="extra-person-activities-title">
    <h2 id="extra-person-activities-title" className="panel-heading">Actividades en proyectos extras</h2>
    {error ? <Notice title="No se pudo cargar el historial" tone="error" announce>{error}</Notice> :
      <DataTable caption="Participaciones en proyectos extras" rows={items ?? []} rowKey={(row) => row.id}
        emptyMessage={items ? "Esta persona no tiene participaciones extras disponibles." : "Cargando participaciones extras."}
        columns={[
          { key: "participationDate", header: "Fecha", render: (row) => row.participationDate.slice(0, 10) },
          { key: "activity", header: "Actividad", render: ({ activity }) => <Link href={`/psdel/registro/actividades-extras/${activity.id}`}>{activity.topic || activity.activityCode}</Link> },
          { id: "project", key: "activity", header: "Proyecto", render: ({ activity }) => activity.project.name },
          { key: "attended", header: "Asistencia", render: (row) => row.attended ? "Asistió" : "No asistió" },
        ]} />}
  </section>;
}
