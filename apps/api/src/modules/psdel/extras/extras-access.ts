import { ForbiddenException } from "@nestjs/common";
import type { Prisma } from "../../../generated/psdel/client.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { assertPsdel } from "../monitoring/monitoring-access.js";

export const personKinds = ["gag-person", "education-person", "extra-person"];
export const psdelRosterId = "145a3c61-c8b0-4bb5-9123-778453efd1ac";
export const psdelRosterName = "Padrón PSDEL";

export function assertExtrasAccess(user: AuthenticatedPrincipal) {
  assertPsdel(user);
  if (user.role !== "administrador" && (user.role !== "user" || !user.psdelModule)) {
    throw new ForbiddenException("Tu cuenta no tiene acceso al registro de proyectos extras.");
  }
}

export function extraActivityScope(user: AuthenticatedPrincipal): Prisma.ExtraActivityWhereInput {
  return user.role === "administrador" ? {} : {
    OR: [{ createdById: user.id }, { assignments: { some: { userId: user.id } } }],
  };
}

export function extraPersonScope(user: AuthenticatedPrincipal): Prisma.MonitoringRecordWhereInput {
  const ownExtra = { kind: "extra-person", OR: [{ createdById: user.id }, { data: { path: ["source"], equals: user.psdelModule ?? "" } }] };
  return {
    archivedAt: null,
    ...(user.role === "administrador" ? { kind: { in: personKinds } } : {
      OR: [ownExtra, ...(user.psdelModule === "gag" || user.psdelModule === "education" ? [{ kind: user.psdelModule + "-person" }] : [])],
    }),
  };
}
