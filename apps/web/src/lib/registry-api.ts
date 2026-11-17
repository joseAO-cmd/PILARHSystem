import { ApiRequestError } from "@/lib/auth-api";
import { clearPreloadedGets, takePreloadedGet } from "@/lib/preload-cache";

export type PageResult<T> = { items: T[]; total: number; page: number; pageSize: number };
export type RegistryStatus = "active" | "inactive";
export type Project = {
  id: string; area: "CADE" | "PSDEL"; name: string; code: string | null; implementingOrganization: string;
  donor: string | null; startDate: string; endDate: string | null; generalObjective: string | null;
  targetPopulation: string | null; geographicCoverage: string | null; monitoringLead: string | null;
  status: "active" | "closed"; closedAt: string | null; createdById: string; createdAt: string; updatedAt: string;
  activities?: Array<{ id: string; activityCode: string; activityDate: string; type: { name: string } | null; leadTechnician: string }>;
  _count?: { activities: number };
};
export type CatalogItem = { id: string; area: "CADE" | "PSDEL"; type: CatalogType; name: string; value: string | null; sortOrder: number; isActive: boolean };
export type CatalogType = "activity_type" | "sex" | "modality" | "age_range" | "evidence_type" | "evidence_status";
export type PersonRow = { id: string; personCode: string; firstNames: string; lastNames: string; nationalId: string | null; organization: string | null; status: "active" | "inactive"; createdById: string; assignments: { userId: string }[]; createdAt: string; birthDate?: string | null; sex?: { name: string } | null; _count?: { participations: number } };
export type Person = PersonRow & {
  area: "CADE" | "PSDEL"; sexCatalogId: string | null; sex: { name: string } | null; birthDate: string | null;
  ethnicGroup: string | null; disability: string | null; phone: string | null; email: string | null;
  department: string | null; municipality: string | null; village: string | null; hamlet: string | null;
  community: string | null; jobRole: string | null; observations: string | null; createdById: string;
  assignments: { userId: string }[]; updatedAt: string;
  participations?: Array<{ id: string; participationDate: string; attended: boolean; organization: string | null; activity: { id: string; activityCode: string; activityDate: string; project: { name: string } } }>;
};
export type ActivityStatus = "draft" | "active" | "cancelled";
export type ActivityRow = {
  id: string; area: "CADE" | "PSDEL"; activityCode: string; projectId: string; rosterGroupId: string | null; project: { name: string; code: string | null };
  activityDate: string; startTime: string | null; endTime: string | null; leadTechnician: string; fieldTechnicians: string[];
  typeCatalogId: string | null; type: { name: string } | null; component: string | null; result: string | null;
  operationalPlanActivity: string | null; thematicArea: string | null; topic: string | null; subtopic: string | null;
  modalityCatalogId: string | null; modality: { name: string } | null; methodology: string | null; department: string | null;
  municipality: string | null; village: string | null; hamlet: string | null; community: string | null; microbasin: string | null;
  latitude: string | number | null; longitude: string | number | null; objective: string | null; description: string | null;
  observations: string | null; recordingResponsible: string | null; status: ActivityStatus; createdById: string; createdAt: string;
  assignments: { userId: string }[]; activityIndicators: { indicatorId: string }[]; updatedAt: string;
};
export type Participation = {
  id: string; area: "CADE" | "PSDEL"; participationCode: string; activityId: string; personId: string;
  participationDate: string; attended: boolean; signatureRecorded: boolean; duplicateConfirmed: boolean;
  duplicateReason: string | null; status: "active" | "cancelled"; organization: string | null; jobRole: string | null;
  observations: string | null; createdById: string; person: { personCode: string; firstNames: string; lastNames: string; nationalId: string | null; organization: string | null; jobRole: string | null };
};
export type AssignableUser = { id: string; email: string };
export type RegistryGroup = {
  id: string; area: "CADE" | "PSDEL"; name: string; projectId: string | null; project: { name: string; code: string | null } | null;
  opinionId: string | null; opinion: { name: string } | null; department: string | null; municipality: string | null;
  village: string | null; hamlet: string | null; community: string | null; observations: string | null;
  status: "active" | "inactive"; createdById: string; createdAt: string; updatedAt: string;
  assignments: { userId: string }[]; _count: { members: number };
};
export type GroupOpinion = { id: string; area: "CADE" | "PSDEL"; name: string; department: string | null };
export type IndicatorMeasurement = "unique_people" | "participations" | "attendees" | "activities" | "new_people";
export type Indicator = {
  id: string; area: "CADE" | "PSDEL"; name: string; unit: string; target: string | number; description: string | null;
  measurement: IndicatorMeasurement; sexCatalogId: string | null; projectId: string | null;
  project: { id: string; name: string; code: string | null } | null; sex: { name: string } | null;
  sortOrder: number; isActive: boolean; value: number;
};
export type Evidence = {
  id: string; area: "CADE" | "PSDEL"; activityId: string; name: string; type: string; reviewStatus: "pending" | "complete";
  hasFile: boolean; originalName: string | null; mimeType: string | null; fileSize: string | null;
  externalUrl: string | null; observations: string | null; isVoided: boolean; createdAt: string;
};
export type RosterGroupOption = { id: string; recordId: string; organizationType: string | null; department: string | null; municipality: string | null; village: string | null; opinionName: string | null; _count: { memberships: number } };

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8101/api";

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isMultipart = typeof FormData !== "undefined" && options.body instanceof FormData;
  const url = `${API_BASE_URL}${path}`;
  if (!options.method || options.method.toUpperCase() === "GET") {
    const preloaded = takePreloadedGet(url);
    if (preloaded) return await preloaded as T;
  } else clearPreloadedGets();
  const response = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body && !isMultipart ? { "Content-Type": "application/json" } : {}),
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
  people: (search = "", status: "all" | RegistryStatus = "all", page = 1, filters: { nationalId?: string; organization?: string; registrationType?: "new" | "old" } = {}) => request<PageResult<PersonRow>>(`/people${queryString({ search, status, page: String(page), ...filters })}`),
  person: (id: string) => request<Person>(`/people/${id}`),
  createPerson: (data: Record<string, unknown>) => request<Person>("/people", { method: "POST", body: bodyJson(data) }),
  updatePerson: (id: string, data: Record<string, unknown>) => request<Person>(`/people/${id}`, { method: "PATCH", body: bodyJson(data) }),
  setPersonStatus: (id: string, status: "active" | "inactive") => request<Person>(`/people/${id}/status`, { method: "POST", body: JSON.stringify({ status }) }),
  activities: (search = "", status: "all" | RegistryStatus = "all", page = 1, filters: { projectId?: string; activityDate?: string; department?: string; technician?: string } = {}) => request<PageResult<ActivityRow>>(`/activities${queryString({ search, status, page: String(page), ...filters })}`),
  activity: (id: string) => request<ActivityRow>(`/activities/${id}`),
  createActivity: (data: Record<string, unknown>) => request<ActivityRow>("/activities", { method: "POST", body: bodyJson(data) }),
  updateActivity: (id: string, data: Record<string, unknown>) => request<ActivityRow>(`/activities/${id}`, { method: "PATCH", body: bodyJson(data) }),
  setActivityStatus: (id: string, status: ActivityStatus) => request<ActivityRow>(`/activities/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  participations: (activityId: string) => request<Participation[]>(`/activities/${activityId}/participations`),
  createParticipation: (activityId: string, data: Record<string, unknown>) => request<Participation>(`/activities/${activityId}/participations`, { method: "POST", body: bodyJson(data) }),
  addRosterParticipations: (activityId: string, participants: Array<{ personId: string; observations: string; signatureRecorded: boolean }>) => request<Participation[]>(`/activities/${activityId}/participations/roster`, { method: "POST", body: bodyJson({ participants }) }),
  updateParticipation: (activityId: string, participationId: string, data: Record<string, unknown>) => request<Participation>(`/activities/${activityId}/participations/${participationId}`, { method: "PATCH", body: bodyJson(data) }),
  cancelParticipation: (activityId: string, participationId: string) => request<Participation>(`/activities/${activityId}/participations/${participationId}/cancel`, { method: "POST" }),
  assignableUsers: () => request<AssignableUser[]>("/admin/accounts/assignable"),
  groups: (search = "", status: "all" | RegistryStatus = "active", page = 1, filters: { department?: string; opinionId?: string } = {}) => request<PageResult<RegistryGroup>>(`/groups${queryString({ search, status, page: String(page), ...filters })}`),
  group: (id: string) => request<RegistryGroup>(`/groups/${id}`),
  groupOpinions: () => request<GroupOpinion[]>("/groups/opinions"),
  createGroupOpinion: (data: Record<string, unknown>) => request<GroupOpinion>("/groups/opinions", { method: "POST", body: bodyJson(data) }),
  createGroup: (data: Record<string, unknown>) => request<RegistryGroup>("/groups", { method: "POST", body: bodyJson(data) }),
  updateGroup: (id: string, data: Record<string, unknown>) => request<RegistryGroup>(`/groups/${id}`, { method: "PATCH", body: bodyJson(data) }),
  setGroupStatus: (id: string, status: "active" | "inactive") => request<RegistryGroup>(`/groups/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  groupMembers: (id: string) => request<Array<{ id: string; nameInGroup: string | null; person: { id: string; personCode: string; firstNames: string; lastNames: string; nationalId: string | null; birthDate: string | null; importedMembership: { id: string } | null; sex: { name: string } | null; organization: string | null; jobRole: string | null; _count: { participations: number } } }>>(`/groups/${id}/members`),
  addGroupMember: (id: string, personId: string, nameInGroup?: string) => request(`/groups/${id}/members`, { method: "POST", body: bodyJson({ personId, nameInGroup }) }),
  removeGroupMember: (id: string, memberId: string) => request(`/groups/${id}/members/${memberId}/deactivate`, { method: "POST" }),
  indicators: (filters: Record<string, string | undefined> = {}, includeInactive = false) => request<{ items: Indicator[]; filters: Record<string, unknown>; definitions: Record<IndicatorMeasurement, string> }>(`/indicators${queryString({ ...filters, includeInactive: includeInactive ? "true" : undefined })}`),
  createIndicator: (data: Record<string, unknown>) => request<Indicator>("/indicators", { method: "POST", body: bodyJson(data) }),
  updateIndicator: (id: string, data: Record<string, unknown>) => request<Indicator>(`/indicators/${id}`, { method: "PATCH", body: bodyJson(data) }),
  setIndicatorActive: (id: string, isActive: boolean) => request<Indicator>(`/indicators/${id}/status`, { method: "PATCH", body: JSON.stringify({ isActive }) }),
  evidences: (activityId: string, includeVoided = false) => request<Evidence[]>(`/evidences/activity/${activityId}${queryString({ includeVoided: String(includeVoided) })}`),
  addEvidence: (activityId: string, data: { name: string; type: string; reviewStatus: "pending" | "complete"; externalUrl: string; observations: string; file?: File }) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(data)) if (key !== "file" && value) form.set(key, value);
    if (data.file) form.set("file", data.file);
    return request<Evidence>(`/evidences/activity/${activityId}`, { method: "POST", body: form });
  },
  updateEvidence: (id: string, data: { name: string; type: string; reviewStatus: "pending" | "complete"; externalUrl: string; observations: string; file?: File }) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(data)) if (key !== "file" && value) form.set(key, value);
    if (data.file) form.set("file", data.file);
    return request<Evidence>(`/evidences/${id}`, { method: "PATCH", body: form });
  },
  setEvidenceStatus: (id: string, reviewStatus: "pending" | "complete") => request<Evidence>(`/evidences/${id}/review`, { method: "PATCH", body: JSON.stringify({ reviewStatus }) }),
  voidEvidence: (id: string) => request<Evidence>(`/evidences/${id}/void`, { method: "POST" }),
  rosterPreview: (file: File) => { const form = new FormData(); form.set("file", file); return request<RosterPreview>("/roster/import/preview", { method: "POST", body: form }); },
  rosterConfirm: (file: File, contentHash: string) => { const form = new FormData(); form.set("file", file); form.set("contentHash", contentHash); return request<RosterImportResult>("/roster/import/confirm", { method: "POST", body: form }); },
  rosterHistory: () => request<RosterImportResult[]>("/roster/import/history"),
  rosterGroups: () => request<RosterGroupOption[]>("/roster/groups"),
  rosterPeople: (search: string) => request<RosterPerson[]>(`/roster/people${queryString({ search })}`),
  rosterMemberships: (groupId: string) => request<RosterMembership[]>(`/roster/groups/${groupId}/memberships`),
  addManualRosterMembership: (groupId: string, data: { personId: string; memberName?: string }) => request("/roster/groups/" + groupId + "/manual-memberships", { method: "POST", body: JSON.stringify(data) }),
  deactivateManualRosterMembership: (groupId: string, membershipId: string) => request(`/roster/groups/${groupId}/manual-memberships/${membershipId}/status`, { method: "PATCH" }),
  rosterTemplateUrl: `${API_BASE_URL}/roster/import/template`,
  evidenceDownloadUrl: (id: string) => `${API_BASE_URL}/evidences/${id}/download`,
  quality: (filters: Record<string, string | undefined> = {}) => request<QualityPage>(`/quality${queryString(filters)}`),
  reportActivities: (filters: Record<string, string | undefined> = {}) => request<ReportActivityPage>(`/reports/activities${queryString(filters)}`),
  analysisDashboard: (filters: Record<string, string | undefined> = {}) => request<AnalysisDashboard>(`/analysis/dashboard${queryString(filters)}`),
  observations: (filters: Record<string, string | undefined> = {}) => request<ObservationPage>(`/analysis/observations${queryString(filters)}`),
  groupParticipations: (filters: Record<string, string | undefined> = {}) => request<GroupParticipationPage>(`/analysis/group-participations${queryString(filters)}`),
  reportCsvUrl: (filters: Record<string, string | undefined>) => `${API_BASE_URL}/reports/export.csv${queryString(filters)}`,
};

export type RosterPreview = { fileName: string; byteSize: number; contentHash: string; requiredColumns: string[]; optionalColumns: string[]; totalRows: number; validRows: number; invalidRows: number; errors: { row: number; code: string }[]; alreadyImported: { importedAt: string; importedRows: number } | null };
export type RosterImportResult = { alreadyImported?: boolean; id?: string; totalRows: number; importedRows: number; skippedRows: number; createdAt: string; fileName?: string; contentHash?: string; rowIssues?: { row: number; code: string }[] };
export type RosterPerson = { id: string; personCode: string; firstNames: string; lastNames: string; nationalId: string | null; organization: string | null; birthDate: string | null };
export type RosterMembership = { id: string; memberName: string | null; reportedAge: number | null; source: "manual" | "imported"; sourceRow: number | null; person: RosterPerson; createdAt: string };
export type QualityIssue = { activityId: string; activityCode: string; date: string; title: string; project: string; code: string; severity: "info" | "warning"; label: string; detail: string };
export type QualityPage = { items: QualityIssue[]; totalActivities: number; page: number; pageSize: number; filters: Record<string, string | null>; definitions: Record<string, string> };
export type ReportActivityRow = { id: string; activityCode: string; activityDate: string; topic: string | null; municipality: string | null; project: { name: string }; participantCount: number };
export type ReportActivityPage = { items: ReportActivityRow[]; total: number; page: number; pageSize: number };
export type AnalysisDashboard = { area: "CADE" | "PSDEL"; filters: Record<string, string | null>; definitions: Record<string, string>; totals: { activities: number; participations: number; attendees: number; uniquePeople: number }; byProject: Array<{ id: string; name: string; code: string | null; activities: number; participations: number; attendees: number }>; byLocation: Array<{ department: string; municipality: string; activities: number }>; byPeopleLocation: Array<{ department: string; municipality: string; activities: number }>; byCoordinates: Array<{ latitude: number; longitude: number; activities: number }>; charts: { bySex: Array<{ label: string; value: number }>; byAge: Array<{ label: string; value: number }>; byMonth: Array<{ label: string; value: number }>; byTheme: Array<{ label: string; value: number }>; byTechnician: Array<{ label: string; value: number }>; byMunicipality: Array<{ label: string; value: number }>; observations: Array<{ label: string; value: number }>; indicators: Array<{ id: string; label: string; value: number; target: number; unit: string }> }; generatedAt: string };
export type ObservationRow = { id: string; observations: string | null; person: { firstNames: string; lastNames: string; nationalId: string | null }; activity: { id: string; activityCode: string; activityDate: string; project: { name: string } } };
export type ObservationPage = { items: ObservationRow[]; total: number; page: number; pageSize: number };
export type GroupParticipationRow = { id: string; participationCode: string; participationDate: string; attended: boolean; organization: string | null; jobRole: string | null; activity: { id: string; activityCode: string; activityDate: string; leadTechnician: string; fieldTechnicians: string[]; project: { name: string }; rosterGroup: { recordId: string; department: string | null; municipality: string | null; opinionName: string | null } | null }; person: { personCode: string; firstNames: string; lastNames: string } };
export type GroupParticipationPage = { items: GroupParticipationRow[]; total: number; page: number; pageSize: number };
