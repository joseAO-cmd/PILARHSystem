import { psdelModuleLabels, type PsdelModule } from "@/lib/auth-api";
import type { Kind, Row, Workspace } from "@/lib/psdel-monitoring-api";

export const root = "/psdel";
export const financePath = `${root}/control-monetario`;
export const rseActivitiesPath = (projectId: string) => `${root}/rse/${projectId}/actividades`;
export const areas: { id: PsdelModule; label: string; consult: string }[] = [
  { id: "gag", label: "GAG y PGAG", consult: "/psdel/grupos" },
  { id: "education", label: psdelModuleLabels.education, consult: "/psdel/jornadas" },
  { id: "rse", label: "RSE", consult: "/psdel/rse" },
];
export const consultations = {
  grupos: { title: "GAG y PGAG", kind: "gag-activity", area: "gag" },
  jornadas: { title: psdelModuleLabels.education, kind: "education-activity", area: "education" },
  rse: { title: "RSE", kind: "rse-project", area: "rse" },
  participantes: { title: "Personas", kind: null, area: null },
} as const;
export type Consultation = keyof typeof consultations;
export const registrationItems: Record<PsdelModule, { kind: Kind; label: string }[]> = {
  gag: [{ kind: "gag-project", label: "Proyecto trimestral" }, { kind: "gag-activity", label: "Actividad" }, { kind: "gag-person", label: "Personas" }],
  education: [{ kind: "education-activity", label: "Actividad" }, { kind: "education-person", label: "Personas" }],
  rse: [{ kind: "rse-provider", label: "Donante" }, { kind: "rse-investment", label: "Control monetario" }, { kind: "rse-project", label: "Proyecto" }, { kind: "rse-activity", label: "Actividad" }],
};
export const names = (row: Row) => [row.data.firstName, row.data.lastName].filter(Boolean).join(" ");
const lempiras = new Intl.NumberFormat("es-HN", { style: "currency", currency: "HNL" });
export function formatMoney(value: string | number | undefined | null) {
  const [whole, fraction = ""] = String(value ?? 0).split(".");
  return lempiras.formatToParts(BigInt(whole)).map((part) =>
    part.type === "fraction" ? fraction.padEnd(2, "0") : part.value).join("");
}
export function executedMoney(value: string, suffix = " L") {
  return "-" + formatMoney(value).replace(/[^\d.,]/g, "") + suffix;
}
export function sumMoney(rows: Row[]) {
  const scale = BigInt(100);
  const cents = rows.reduce((total, row) => {
    const [whole, fraction = ""] = (row.amount ?? "0").split(".");
    return total + BigInt(whole) * scale + BigInt(fraction.padEnd(2, "0"));
  }, BigInt(0));
  return `${cents / scale}.${String(cents % scale).padStart(2, "0")}`;
}
export const location = (row: Row, key = "community") => [row.data.department, row.data[key]].filter(Boolean).join(", ");
export const catalogLookup = (workspace: Workspace, category: string, code: string | number | undefined) =>
  code ? workspace.rows.find((row) => row.kind === "catalog" && row.data.category === category && row.data.code === code)?.name ?? String(code) : "";
const recordIndexes = new WeakMap<Workspace, Map<string, Row>>();
export function find(workspace: Workspace, id: string | null | undefined) {
  if (!id) return;
  let index = recordIndexes.get(workspace);
  if (!index) {
    index = new Map(workspace.rows.map((row) => [row.id, row]));
    recordIndexes.set(workspace, index);
  }
  return index.get(id);
}
export const formUrl = (kind: Kind, query: Record<string, string> = {}) => {
  const search = new URLSearchParams(query).toString();
  return `${root}/registro/formulario/${kind}${search ? `?${search}` : ""}`;
};
export function defaultDestination(kind: Kind, workspace: Workspace, query: Record<string, string>) {
  if (kind === "catalog") return `${root}/configuracion${query.category ? `/${query.category}` : ""}`;
  if (kind === "indicator") return `${root}/indicadores`;
  if (kind.endsWith("-person")) return `${root}/participantes`;
  return areas.find((item) => item.id === workspace.forms[kind].area)?.consult ?? root;
}

export const normalized = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es-HN");
export const csvFrom = (headers: string[], rows: (string | number | null | undefined)[][]) => {
  const cell = (value: string | number | null | undefined) => {
    const text = String(value ?? "");
    const safe = typeof value === "string" && /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return [headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
};
