import type { Prisma } from "../../../generated/prisma/client.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";

export function personAccessWhere(principal: AuthenticatedPrincipal): Prisma.PersonWhereInput {
  if (principal.role === "administrador" || principal.area === "CADE") return { area: principal.area };
  return {
    area: principal.area,
    OR: [
      { createdById: principal.id },
      { assignments: { some: { userId: principal.id, area: principal.area } } },
      { importedMembership: { isNot: null } },
    ],
  };
}

export function activityAccessWhere(principal: AuthenticatedPrincipal): Prisma.ActivityWhereInput {
  if (principal.generalAnalysis) return { area: principal.area, status: "active" };
  if (principal.role === "administrador") return { area: principal.area };
  return {
    area: principal.area,
    OR: [
      { createdById: principal.id },
      { assignments: { some: { userId: principal.id, area: principal.area } } },
    ],
  };
}

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

export function opaqueCode(prefix: "P" | "ACT" | "PAR"): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
  return `${prefix}-${suffix}`;
}

export function dateValue(value: string | undefined): Date | undefined {
  return value ? new Date(`${value.slice(0, 10)}T00:00:00.000Z`) : undefined;
}
