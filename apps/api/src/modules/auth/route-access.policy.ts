import type { AuthenticatedPrincipal } from "./auth.types.js";

export function routeAccess(
  principal: AuthenticatedPrincipal,
  method: string | undefined,
  generalAccess: AuthenticatedPrincipal["area"] | "session" | undefined,
  roles: readonly AuthenticatedPrincipal["role"][],
  allowsTemporaryPassword: boolean,
) {
  if (roles.length && !roles.includes(principal.role)) return { outcome: "forbidden" } as const;
  if (principal.role === "administrador_general" && (!generalAccess || (generalAccess !== "session" && method !== "GET"))) {
    return { outcome: "analysis_only" } as const;
  }
  if (principal.mustChangePassword && !allowsTemporaryPassword) return { outcome: "password_required" } as const;
  const authorized: AuthenticatedPrincipal = principal.role === "administrador_general" && generalAccess && generalAccess !== "session"
    ? { ...principal, area: generalAccess, generalAnalysis: true }
    : principal;
  return { outcome: "allowed", principal: authorized } as const;
}

export function permitsCsrfRequest(request: { method?: string; origin?: string; header?: string; site?: string }, expectedOrigin: string) {
  const method = request.method?.toUpperCase();
  return method === "GET" || method === "HEAD" || method === "OPTIONS" ||
    (request.header === "1" && request.origin === expectedOrigin &&
      (request.site === undefined || request.site === "same-origin" || request.site === "same-site"));
}
