import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MonitoringWorkspace } from "@/components/psdel/monitoring/MonitoringWorkspace";

export const metadata: Metadata = { title: "PSDEL" };

export default async function PsdelPage({ params, searchParams }: {
  params: Promise<{ segments?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { segments = [] } = await params;
  if (!segments.length) redirect("/psdel/analisis");
  const entries = await searchParams;
  const query = Object.fromEntries(Object.entries(entries).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  return <MonitoringWorkspace segments={segments} query={query} />;
}
