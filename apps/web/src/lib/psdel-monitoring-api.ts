import { request, type PsdelModule } from "./auth-api";

export type Kind = "gag-project" | "gag-activity" | "gag-person" | "education-activity" | "education-person" |
  "rse-provider" | "rse-investment" | "rse-project" | "rse-activity" | "rse-beneficiary" | "gag-emblematic" | "indicator" | "catalog" | "extra-person";
export type Values = Record<string, string | number>;
export type Row = { id: string; kind: Kind; name: string; data: Values; editable: boolean; deletable?: boolean; parentId: string | null; amount: string | null };
export type Field = {
  key: string; label: string; type: "text" | "note" | "date" | "time" | "integer" | "decimal" | "money" | "email" | "tel" | "department" | "catalog" | "reference";
  required?: boolean; section?: string; category?: string; reference?: Kind; min?: number; max?: number;
};
export type Workspace = {
  rows: Row[]; departments: string[]; forms: Record<Kind, { title: string; area?: PsdelModule; fields: Field[] }>;
  catalogLabels: Record<string, string>; fixedCatalogCodes: Record<string, Record<string, string>>; areas: Record<PsdelModule, string>;
};
export type Option = { value: string; label: string };
export type Point = { label: string; total: number };
export type ReportRow = { type: string; name: string; department: string; date: string; project: string; total: number };
export type FinanceProject = {
  id: string; name: string; assigned: string; executed: string; remaining: number;
  activities: { id: string; name: string; date: string; amount: string }[];
};
export type Finance = { id: string; name: string; date: string; provider: string; purpose: string; notes: string; total: string; spent: string; balance: string; executed: string; remaining: number; projects: FinanceProject[] };
export type Indicator = { id: string; name: string; measurement: string; date: string; description: string; goal: number; current: number };
export type Analysis = {
  sections: {
    area: PsdelModule; label: string; reportingRows: ReportRow[]; finance: Finance[]; financeSummary: { total: string; spent: string; executed: string; balance: string } | null; indicators: Indicator[];
    demographics: { men: number; women: number; averageAge: number | null };
    totals: { projects: number; activities: number; people: number; attendance: number };
    department: Point[]; breakdown: Point[]; monthly: Point[]; participation: Point[];
  }[];
  projects: { id: string; name: string; area: PsdelModule }[];
  areas: Option[];
};

const prefix = "/psdel/monitoring";
export const monitoring = {
  workspace: (rseRegistration = false) => request<Workspace>(`${prefix}/workspace${rseRegistration ? "?registration=rse-project" : ""}`),
  analysis: (filters: Record<string, string>) => request<Analysis>(`${prefix}/analysis?${new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value),
  )}`),
  save: (kind: Kind, values: Values, id?: string) => request<Row>(`${prefix}/records/${kind}${id ? `/${id}` : ""}`,
    { method: id ? "PATCH" : "POST", body: JSON.stringify(values) }),
  remove: (row: Row) => request<void>(`${prefix}/records/${row.kind}/${row.id}`, { method: "DELETE" }),
};
