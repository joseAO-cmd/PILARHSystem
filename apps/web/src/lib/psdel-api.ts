import { clearPreloadedGets, takePreloadedGet } from "@/lib/preload-cache";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8101/api";

export type PsdelGag = { id: string; name: string; municipality: string; community: string | null; meetingDay: string | null; meetingTime: string | null; startedAt: string | null; lifeYears: string | null; womenCount: number | null; girlsCount: number | null; boysCount: number | null; weeklySavingsQuota: string | null; representatives: Array<{ name?: string | null; phone?: string | null }> | null; volunteer: string | null; assignedUserId?: string | null; status: string; _count?: { reports: number } };
export type PsdelPgagMembership = { id: string; sourceGagName: string; womenCount: number | null; monthlyFee: string | null; roleNotes: string | null; representative: string | null; phone: string | null };
export type PsdelPgag = { id: string; name: string; location: string | null; createdOn?: string | null; monthlyContribution: string | null; quarterlyIncome: string | null; investmentType: string | null; actionPlanProgress: string | null; managementActions: string | null; managementRoles: string | null; coordinatingActors: string | null; meetingDay: string | null; meetingTime: string | null; representatives: unknown; volunteer: string | null; regulationFrequency: string | null; rubricScores: Record<string, string | number> | null; observations: string | null; assignedUserId?: string | null; memberships?: PsdelPgagMembership[] };
export type PsdelRetiredGroup = { id: string; kind: "GAG" | "PGAG"; name: string; municipality: string; community: string | null; startedAt?: string | null; retiredAt: string | null; womenCount?: number | null; girlsCount?: number | null; boysCount?: number | null; finalSavings: string | null; finalLoans: string | null; reason: string | null; assignedUserId?: string | null };
export type EducationParticipant = { id: string; fullName: string; gender: string | null; phone: string | null; location: string | null; economicActivity: string | null; assignedUserId?: string | null };
export type EducationSession = { id: string; title: string; heldAt: string | null; municipality: string | null; community: string | null; topics: string | null; technician: string | null; observations: string | null; assignedUserId?: string | null; _count?: { attendances: number } };
export type PsdelEvidence = { id: string; entityType: string; entityId: string; name: string; originalName: string | null; mimeType: string | null; externalUrl: string | null; observations: string | null; hasFile: boolean; createdAt: string };

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isForm = options.body instanceof FormData;
  const url = `${API_BASE_URL}${path}`;
  if (!options.method || options.method.toUpperCase() === "GET") {
    const preloaded = takePreloadedGet(url);
    if (preloaded) return await preloaded as T;
  } else clearPreloadedGets();
  const response = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body && !isForm ? { "Content-Type": "application/json" } : {}),
      ...(options.method && !["GET", "HEAD", "OPTIONS"].includes(options.method.toUpperCase()) ? { "X-Dcm-Request": "1" } : {}),
      ...options.headers,
    },
  });
  const payload = response.status === 204 ? undefined : await response.json().catch(async () => await response.text());
  if (!response.ok) {
    const message = payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string" ? payload.message : "No se pudo completar la solicitud.";
    throw new Error(message);
  }
  return payload as T;
}

const json = (method: "POST" | "PATCH", value: unknown): RequestInit => ({ method, body: JSON.stringify(value) });

export const psdelApi = {
  summary: () => request<{ gags: number; pgags: number; retiredGroups: number; participants: number; sessions: number; quarterReports: number; generatedAt: string }>("/psdel/summary"),
  gags: (search = "") => request<{ items: PsdelGag[] }>(`/psdel/gags?${new URLSearchParams({ search })}`),
  assignableUsers: () => request<Array<{ id: string; email: string }>>("/psdel/assignable-users"),
  createGag: (data: Record<string, unknown>) => request<PsdelGag>("/psdel/gags", json("POST", data)),
  updateGag: (id: string, data: Record<string, unknown>) => request<PsdelGag>(`/psdel/gags/${id}`, json("PATCH", data)),
  reports: (gagId: string, filters: { year?: string; quarter?: string } = {}) => request<Array<Record<string, unknown>>>(`/psdel/gags/${gagId}/reports?${new URLSearchParams(filters)}`),
  createReport: (gagId: string, data: Record<string, unknown>) => request<Record<string, unknown>>(`/psdel/gags/${gagId}/reports`, json("POST", data)),
  pgags: (search = "") => request<{ items: PsdelPgag[] }>(`/psdel/pgags?${new URLSearchParams({ search })}`),
  createPgag: (data: Record<string, unknown>) => request<PsdelPgag>("/psdel/pgags", json("POST", data)),
  updatePgag: (id: string, data: Record<string, unknown>) => request<PsdelPgag>(`/psdel/pgags/${id}`, json("PATCH", data)),
  addPgagMembership: (pgagId: string, data: Record<string, unknown>) => request<PsdelPgagMembership>(`/psdel/pgags/${pgagId}/memberships`, json("POST", data)),
  retired: (search = "") => request<{ items: PsdelRetiredGroup[] }>(`/psdel/retired-groups?${new URLSearchParams({ search })}`),
  createRetired: (data: Record<string, unknown>) => request<PsdelRetiredGroup>("/psdel/retired-groups", json("POST", data)),
  updateRetired: (id: string, data: Record<string, unknown>) => request<PsdelRetiredGroup>(`/psdel/retired-groups/${id}`, json("PATCH", data)),
  participants: (search = "") => request<{ items: EducationParticipant[] }>(`/psdel/participants?${new URLSearchParams({ search })}`),
  createParticipant: (data: Record<string, unknown>) => request<EducationParticipant>("/psdel/participants", json("POST", data)),
  updateParticipant: (id: string, data: Record<string, unknown>) => request<EducationParticipant>(`/psdel/participants/${id}`, json("PATCH", data)),
  sessions: (search = "") => request<{ items: EducationSession[] }>(`/psdel/sessions?${new URLSearchParams({ search })}`),
  createSession: (data: Record<string, unknown>) => request<EducationSession>("/psdel/sessions", json("POST", data)),
  updateSession: (id: string, data: Record<string, unknown>) => request<EducationSession>(`/psdel/sessions/${id}`, json("PATCH", data)),
  addAttendance: (sessionId: string, participantId: string) => request<Record<string, unknown>>(`/psdel/sessions/${sessionId}/attendance`, json("POST", { participantId, status: "attended" })),
  attendance: (sessionId: string) => request<Array<{ id: string; status: string; notes: string | null; participant: Pick<EducationParticipant, "id" | "fullName" | "gender" | "phone" | "location"> }>>(`/psdel/sessions/${sessionId}/attendance`),
  evidence: (entityType: string, entityId: string) => request<PsdelEvidence[]>(`/psdel/evidence?${new URLSearchParams({ entityType, entityId })}`),
  addEvidence: (data: FormData) => request<PsdelEvidence>("/psdel/evidence", { method: "POST", body: data }),
  voidEvidence: (id: string) => request<void>(`/psdel/evidence/${id}/void`, { method: "POST" }),
  exportUrl: (dataset: string, filters: { year?: string; quarter?: string } = {}) => `${API_BASE_URL}/psdel/exports/${dataset}.csv?${new URLSearchParams(filters)}`,
  downloadEvidenceUrl: (id: string) => `${API_BASE_URL}/psdel/evidence/${id}/download`,
};
