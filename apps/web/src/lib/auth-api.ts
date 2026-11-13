export type SignedInUser = {
  id: string;
  email: string;
  role: "administrador" | "user";
  area: "CADE" | "PSDEL";
  mustChangePassword: boolean;
};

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
    throw new Error(message);
  }
  return payload as T;
}

export const authApi = {
  me: () => request<{ user: SignedInUser }>("/auth/me"),
  login: (email: string, password: string) => request<{ user: SignedInUser }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  }),
  logout: () => request<void>("/auth/logout", { method: "POST" }),
  requestPasswordReset: (email: string) => request<{ message: string }>("/auth/password-recovery/request", {
    method: "POST",
    body: JSON.stringify({ email }),
  }),
  completePasswordReset: (token: string, newPassword: string) => request<{ message: string }>("/auth/password-recovery/complete", {
    method: "POST",
    body: JSON.stringify({ token, newPassword }),
  }),
  changePassword: (path: "/auth/password/first-change" | "/auth/password/change", currentPassword: string, newPassword: string) =>
    request<{ user: SignedInUser }>(path, { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) }),
};
