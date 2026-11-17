export type SignedInUser = {
  id: string;
  email: string;
  role: "administrador" | "user";
  area: "CADE" | "PSDEL";
  mustChangePassword: boolean;
};

export type ManagedAccount = {
  id: string;
  email: string;
  role: "administrador" | "user";
  area: "CADE" | "PSDEL";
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

async function request<T>(path: string, options: RequestInit = {}, timeoutMs?: number): Promise<T> {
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
  createAccount: (email: string) => request<{ account: ManagedAccount; temporaryPassword: string }>("/admin/accounts", {
    method: "POST", body: JSON.stringify({ email }),
  }),
  updateAccountEmail: (id: string, email: string) => request<ManagedAccount>(`/admin/accounts/${id}`, {
    method: "PATCH", body: JSON.stringify({ email }),
  }),
  setAccountActive: (id: string, active: boolean) => request<ManagedAccount>(`/admin/accounts/${id}/${active ? "reactivate" : "disable"}`, { method: "POST" }),
  resetAccountPassword: (id: string) => request<{ account: ManagedAccount; temporaryPassword: string }>(`/admin/accounts/${id}/reset-password`, { method: "POST" }),
};
