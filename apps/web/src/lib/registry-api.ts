import { ApiRequestError } from "@/lib/auth-api";

export type PageResult<T> = { items: T[]; total: number; page: number; pageSize: number };
export type RegistryStatus = "active" | "inactive";
export type Project = {
  id: string; area: "CADE" | "PSDEL"; name: string; code: string | null; implementingOrganization: string;
  donor: string | null; startDate: string; endDate: string | null; generalObjective: string | null;
  targetPopulation: string | null; geographicCoverage: string | null; monitoringLead: string | null;
  status: "active" | "closed"; closedAt: string | null; createdById: string; createdAt: string; updatedAt: string;
};
export type CatalogItem = { id: string; area: "CADE" | "PSDEL"; type: CatalogType; name: string; value: string | null; sortOrder: number; isActive: boolean };
export type CatalogType = "activity_type" | "sex" | "modality" | "age_range" | "evidence_type" | "evidence_status";
export type PersonRow = { id: string; personCode: string; firstNames: string; lastNames: string; nationalId: string | null; organization: string | null; status: "active" | "inactive"; createdAt: string };
export type Person = PersonRow & {
  area: "CADE" | "PSDEL"; sexCatalogId: string | null; sex: { name: string } | null; birthDate: string | null;
  ethnicGroup: string | null; disability: string | null; phone: string | null; email: string | null;
  department: string | null; municipality: string | null; village: string | null; hamlet: string | null;
  community: string | null; jobRole: string | null; observations: string | null; createdById: string;
  assignments: { userId: string }[]; updatedAt: string;
};
export type ActivityStatus = "draft" | "active" | "cancelled";
export type ActivityRow = {
  id: string; area: "CADE" | "PSDEL"; activityCode: string; projectId: string; project: { name: string; code: string | null };
  activityDate: string; startTime: string | null; endTime: string | null; leadTechnician: string; fieldTechnicians: string[];
  typeCatalogId: string | null; type: { name: string } | null; component: string | null; result: string | null;
  operationalPlanActivity: string | null; thematicArea: string | null; topic: string | null; subtopic: string | null;
  modalityCatalogId: string | null; modality: { name: string } | null; methodology: string | null; department: string | null;
  municipality: string | null; village: string | null; hamlet: string | null; community: string | null; microbasin: string | null;
  latitude: string | number | null; longitude: string | number | null; objective: string | null; description: string | null;
  observations: string | null; status: ActivityStatus; createdById: string; createdAt: string;
  assignments: { userId: string }[]; updatedAt: string;
};
export type Participation = {
  id: string; area: "CADE" | "PSDEL"; participationCode: string; activityId: string; personId: string;
  participationDate: string; attended: boolean; signatureRecorded: boolean; duplicateConfirmed: boolean;
  duplicateReason: string | null; status: "active" | "cancelled"; organization: string | null; jobRole: string | null;
  observations: string | null; createdById: string; person: { personCode: string; firstNames: string; lastNames: string; nationalId: string | null; organization: string | null; jobRole: string | null };
};
export type AssignableUser = { id: string; email: string };

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8101/api";

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.method && !["GET", "HEAD", "OPTIONS"].includes(options.method.toUpperCase()) ? { "X-Dcm-Request": "1" } : {}),
      ...options.headers,
    },
  });
  const payload = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) {
    const message = payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string"
      ? payload.message
      : "No se pudo completar la solicitud.";
    throw new ApiRequestError(message, response.status);
  }
  return payload as T;
}

function queryString(params: Record<string, string | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const value = query.toString();
  return value ? `?${value}` : "";
}

function bodyJson(data: Record<string, unknown>) {
  const compact = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined && value !== ""));
  return JSON.stringify(compact);
}

export const registryApi = {
  projects: (search = "", status: "all" | "active" | "inactive" = "all", page = 1) => request<PageResult<Project>>(`/projects${queryString({ search, status, page: String(page) })}`),
  project: (id: string) => request<Project>(`/projects/${id}`),
  createProject: (data: Record<string, unknown>) => request<Project>("/projects", { method: "POST", body: bodyJson(data) }),
  updateProject: (id: string, data: Record<string, unknown>) => request<Project>(`/projects/${id}`, { method: "PATCH", body: bodyJson(data) }),
  closeProject: (id: string) => request<Project>(`/projects/${id}/close`, { method: "POST" }),
  catalogs: (type?: CatalogType, search = "") => request<CatalogItem[]>(`/catalogs${queryString({ type, search })}`),
  createCatalog: (data: Record<string, unknown>) => request<CatalogItem>("/catalogs", { method: "POST", body: bodyJson(data) }),
  updateCatalog: (id: string, data: Record<string, unknown>) => request<CatalogItem>(`/catalogs/${id}`, { method: "PATCH", body: bodyJson(data) }),
  setCatalogActive: (id: string, active: boolean) => request<CatalogItem>(`/catalogs/${id}/${active ? "activate" : "deactivate"}`, { method: "POST" }),
  people: (search = "", status: "all" | RegistryStatus = "all", page = 1) => request<PageResult<PersonRow>>(`/people${queryString({ search, status, page: String(page) })}`),
  person: (id: string) => request<Person>(`/people/${id}`),
  createPerson: (data: Record<string, unknown>) => request<Person>("/people", { method: "POST", body: bodyJson(data) }),
  updatePerson: (id: string, data: Record<string, unknown>) => request<Person>(`/people/${id}`, { method: "PATCH", body: bodyJson(data) }),
  setPersonStatus: (id: string, status: "active" | "inactive") => request<Person>(`/people/${id}/status`, { method: "POST", body: JSON.stringify({ status }) }),
  activities: (search = "", status: "all" | RegistryStatus = "all", page = 1, projectId?: string) => request<PageResult<ActivityRow>>(`/activities${queryString({ search, status, page: String(page), projectId })}`),
  activity: (id: string) => request<ActivityRow>(`/activities/${id}`),
  createActivity: (data: Record<string, unknown>) => request<ActivityRow>("/activities", { method: "POST", body: bodyJson(data) }),
  updateActivity: (id: string, data: Record<string, unknown>) => request<ActivityRow>(`/activities/${id}`, { method: "PATCH", body: bodyJson(data) }),
  setActivityStatus: (id: string, status: ActivityStatus) => request<ActivityRow>(`/activities/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  participations: (activityId: string) => request<Participation[]>(`/activities/${activityId}/participations`),
  createParticipation: (activityId: string, data: Record<string, unknown>) => request<Participation>(`/activities/${activityId}/participations`, { method: "POST", body: bodyJson(data) }),
  updateParticipation: (activityId: string, participationId: string, data: Record<string, unknown>) => request<Participation>(`/activities/${activityId}/participations/${participationId}`, { method: "PATCH", body: bodyJson(data) }),
  cancelParticipation: (activityId: string, participationId: string) => request<Participation>(`/activities/${activityId}/participations/${participationId}/cancel`, { method: "POST" }),
  assignableUsers: () => request<AssignableUser[]>("/admin/accounts/assignable"),
};
