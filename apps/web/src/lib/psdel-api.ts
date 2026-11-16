const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8101/api";

export type PsdelGag = { id: string; name: string; municipality: string; community: string | null; meetingDay: string | null; meetingTime: string | null; startedAt: string | null; womenCount: number | null; girlsCount: number | null; boysCount: number | null; weeklySavingsQuota: string | null; status: string; _count?: { reports: number } };
export type PsdelPgag = { id: string; name: string; location: string | null; monthlyContribution: string | null; quarterlyIncome: string | null; investmentType: string | null; actionPlanProgress: string | null; managementActions: string | null; meetingDay: string | null; meetingTime: string | null; observations: string | null };
export type PsdelRetiredGroup = { id: string; kind: "GAG" | "PGAG"; name: string; municipality: string; community: string | null; retiredAt: string | null; finalSavings: string | null; finalLoans: string | null; reason: string | null };
export type EducationParticipant = { id: string; fullName: string; gender: string | null; phone: string | null; location: string | null; economicActivity: string | null };
export type EducationSession = { id: string; title: string; heldAt: string | null; municipality: string | null; community: string | null; topics: string | null; technician: string | null; observations: string | null; _count?: { attendances: number } };
export type PsdelEvidence = { id: string; entityType: string; entityId: string; name: string; originalName: string | null; mimeType: string | null; externalUrl: string | null; observations: string | null; hasFile: boolean; createdAt: string };

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isForm = options.body instanceof FormData;
  const response = await fetch(`${API_BASE_URL}${path}`, {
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
  reports: (gagId: string) => request<Array<Record<string, unknown>>>(`/psdel/gags/${gagId}/reports`),
  createReport: (gagId: string, data: Record<string, unknown>) => request<Record<string, unknown>>(`/psdel/gags/${gagId}/reports`, json("POST", data)),
  pgags: (search = "") => request<{ items: PsdelPgag[] }>(`/psdel/pgags?${new URLSearchParams({ search })}`),
  createPgag: (data: Record<string, unknown>) => request<PsdelPgag>("/psdel/pgags", json("POST", data)),
  retired: (search = "") => request<{ items: PsdelRetiredGroup[] }>(`/psdel/retired-groups?${new URLSearchParams({ search })}`),
  createRetired: (data: Record<string, unknown>) => request<PsdelRetiredGroup>("/psdel/retired-groups", json("POST", data)),
  participants: (search = "") => request<{ items: EducationParticipant[] }>(`/psdel/participants?${new URLSearchParams({ search })}`),
  createParticipant: (data: Record<string, unknown>) => request<EducationParticipant>("/psdel/participants", json("POST", data)),
  sessions: (search = "") => request<{ items: EducationSession[] }>(`/psdel/sessions?${new URLSearchParams({ search })}`),
  createSession: (data: Record<string, unknown>) => request<EducationSession>("/psdel/sessions", json("POST", data)),
  addAttendance: (sessionId: string, participantId: string) => request<Record<string, unknown>>(`/psdel/sessions/${sessionId}/attendance`, json("POST", { participantId, status: "attended" })),
  evidence: (entityType: string, entityId: string) => request<PsdelEvidence[]>(`/psdel/evidence?${new URLSearchParams({ entityType, entityId })}`),
  addEvidence: (data: FormData) => request<PsdelEvidence>("/psdel/evidence", { method: "POST", body: data }),
  voidEvidence: (id: string) => request<void>(`/psdel/evidence/${id}/void`, { method: "POST" }),
  exportUrl: (dataset: string) => `${API_BASE_URL}/psdel/exports/${dataset}.csv`,
  downloadEvidenceUrl: (id: string) => `${API_BASE_URL}/psdel/evidence/${id}/download`,
};
