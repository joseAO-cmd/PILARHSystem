import { ForbiddenException } from "@nestjs/common";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { forms, type Area, type Kind } from "./monitoring-definition.js";

export function assertPsdel(principal: AuthenticatedPrincipal) {
  if (principal.area !== "PSDEL") throw new ForbiddenException("Este módulo está disponible para cuentas PSDEL.");
}

export function canManage(principal: AuthenticatedPrincipal, kind: Kind, action: "create" | "update" | "delete") {
  if (principal.area !== "PSDEL") return false;
  if (principal.role === "administrador") return true;
  if (kind === "extra-person") return principal.role === "user" && Boolean(principal.psdelModule) && action !== "delete";
  if (action === "delete" || principal.role !== "user" || !principal.psdelModule || forms[kind].area !== principal.psdelModule) return false;
  return principal.psdelModule !== "rse" || kind === "rse-project" || kind === "rse-activity";
}

export function visibleAreas(principal: AuthenticatedPrincipal): Area[] {
  return principal.role !== "user" ? ["gag", "education", "rse"] : principal.psdelModule ? [principal.psdelModule] : [];
}
