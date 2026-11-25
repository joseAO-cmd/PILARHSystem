import { safeLocalPath } from "./safe-local-path";

export type PsdelModule = "education" | "gag" | "rse";

export const psdelModuleLabels = { education: "Educación Financiera", gag: "GAG y PGAG", rse: "RSE" } as const;

export type SignedInUser = {
  id: string;
  email: string;
  displayName?: string | null;
  role: "administrador_general" | "administrador" | "user";
  area: "CADE" | "PSDEL";
  psdelModule?: PsdelModule | null;
  mustChangePassword: boolean;
};

export const cadeDashboardPath = "/analisis";

export const psdelAnalysisPages = [
  { href: "/psdel/analisis", label: "Dashboard", administratorsOnly: false },
  { href: "/psdel/reportes", label: "Reportes", administratorsOnly: false },
  { href: "/psdel/indicadores", label: "Indicadores", administratorsOnly: true },
  { href: "/psdel/control-monetario", label: "Control monetario", administratorsOnly: true },
] as const;

export function generalAnalysisArea(pathname: string): SignedInUser["area"] | undefined {
  if (psdelAnalysisPages.some(({ href }) => pathname === href || pathname.startsWith(`${href}/`))) return "PSDEL";
  if (pathname === "/" || pathname === "/indicadores" || pathname === "/calidad" || /^\/(analisis|observaciones)(?:\/|$)/.test(pathname)) return "CADE";
}

export function generalAnalysisDestination(nextPath: string | null | undefined, selectedArea: SignedInUser["area"]) {
  const target = safeLocalPath(nextPath);
  const pathname = target.split(/[?#]/, 1)[0];
  if (pathname !== "/" && (generalAnalysisArea(pathname) || pathname === "/perfil")) return target;
  return selectedArea === "PSDEL" ? psdelAnalysisPages[0].href : cadeDashboardPath;
}

export function canAccessPsdelModule(user: SignedInUser, module: PsdelModule) {
  return user.area === "PSDEL" && (user.role === "administrador" || user.psdelModule === module);
}

export function psdelHome(user: SignedInUser) {
  if (user.role === "administrador") return "/psdel/analisis";
  if (canAccessPsdelModule(user, "rse")) return "/psdel/rse";
  if (canAccessPsdelModule(user, "gag")) return "/psdel/grupos";
  if (canAccessPsdelModule(user, "education")) return "/psdel/jornadas";
  return "/perfil";
}

export function isPsdelPath(pathname: string) {
  return pathname === "/psdel" || pathname.startsWith("/psdel/");
}

export function signedInDestination(user: SignedInUser, nextPath?: string | null, selectedArea?: SignedInUser["area"]) {
  const target = safeLocalPath(nextPath);
  const [path] = target.split(/[?#]/, 1);
  const pathname = path.replace(/\/+$/, "") || "/";
  const destination = pathname + target.slice(path.length);
  if (user.role === "administrador_general") {
    const requestedArea = pathname === "/" ? undefined : generalAnalysisArea(pathname);
    const area = selectedArea ?? requestedArea ?? user.area;
    return generalAnalysisDestination(requestedArea && requestedArea !== area ? undefined : destination, area);
  }
  if (user.area === "PSDEL") return psdelHome(user);
  if (pathname === "/" || pathname === "/login" || pathname === "/recuperar-contrasena" ||
    pathname === "/cambiar-contrasena" || isPsdelPath(pathname) ||
    (user.role === "user" && (pathname === "/administracion" || pathname.startsWith("/administracion/")))) {
    return cadeDashboardPath;
  }
  return destination;
}

export type ManagedAccount = {
  id: string;
  email: string;
  role: "administrador" | "user";
  area: "CADE" | "PSDEL";
  psdelModule?: PsdelModule | null;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AccountPage = { items: ManagedAccount[]; total: number; page: number; pageSize: number };

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8101/api";

export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiRequestError";
  }
}

export async function request<T>(path: string, options: RequestInit = {}, timeoutMs?: number): Promise<T> {
  const controller = timeoutMs ? new AbortController() : null;
  const timeout = timeoutMs && controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      ...(controller ? { signal: controller.signal } : {}),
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
  } catch (error) {
    if (controller?.signal.aborted) {
      throw new ApiRequestError("La API no respondió en 12 segundos. Comprueba la conexión de red y vuelve a intentarlo.", 0);
    }
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export const authApi = {
  me: () => request<{ user: SignedInUser }>("/auth/me", {}, 12_000),
  updateProfile: (displayName: string) => request<{ user: SignedInUser }>("/auth/profile", {
    method: "PATCH", body: JSON.stringify({ displayName }),
  }),
  login: (area: "CADE" | "PSDEL", email: string, password: string) => request<{ user: SignedInUser }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ area, email, password }),
  }),
  logout: () => request<void>("/auth/logout", { method: "POST" }),
  requestPasswordReset: (area: "CADE" | "PSDEL", email: string) => request<{ message: string }>("/auth/password-recovery/request", {
    method: "POST",
    body: JSON.stringify({ area, email }),
  }),
  completePasswordReset: (token: string, newPassword: string) => request<{ message: string }>("/auth/password-recovery/complete", {
    method: "POST",
    body: JSON.stringify({ token, newPassword }),
  }),
  changePassword: (path: "/auth/password/first-change" | "/auth/password/change", currentPassword: string, newPassword: string) =>
    request<{ user: SignedInUser }>(path, { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) }),
  listAccounts: (search: string, status: "all" | "active" | "inactive", page: number) => {
    const query = new URLSearchParams({ search, status, page: String(page) });
    return request<AccountPage>(`/admin/accounts?${query.toString()}`);
  },
  createAccount: (email: string, password: string, psdelModule?: PsdelModule) => request<{ account: ManagedAccount }>("/admin/accounts", {
    method: "POST", body: JSON.stringify({ email, password, psdelModule }),
  }),
  updateAccountEmail: (id: string, email: string, psdelModule?: PsdelModule) => request<ManagedAccount>(`/admin/accounts/${id}`, {
    method: "PATCH", body: JSON.stringify({ email, psdelModule }),
  }),
  setAccountActive: (id: string, active: boolean) => request<ManagedAccount>(`/admin/accounts/${id}/${active ? "reactivate" : "disable"}`, { method: "POST" }),
  resetAccountPassword: (id: string, password: string) => request<{ account: ManagedAccount }>(`/admin/accounts/${id}/reset-password`, { method: "POST", body: JSON.stringify({ password }) }),
};
