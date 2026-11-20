import { ForbiddenException, Injectable } from "@nestjs/common";
import { ProgramArea, UserRole } from "../../generated/psdel/client.js";
import type { Prisma } from "../../generated/psdel/client.js";
import { PsdelPrismaService } from "../../infrastructure/database/psdel-prisma.service.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";

@Injectable()
export class PsdelRecordAccessService {
  constructor(private readonly psdel: PsdelPrismaService) {}

  assertArea(principal: AuthenticatedPrincipal): void {
    this.psdel.assertConfigured();
    if (principal.area !== ProgramArea.PSDEL) throw new ForbiddenException("Este módulo sólo está disponible para cuentas PSDEL.");
  }

  canAccessModule(principal: AuthenticatedPrincipal, source: string) {
    return principal.role === UserRole.administrador || principal.psdelModule === source;
  }

  assertModule(principal: AuthenticatedPrincipal, source: string) {
    this.assertArea(principal);
    if (!this.canAccessModule(principal, source)) throw new ForbiddenException("No tienes acceso a este módulo de PSDEL.");
  }

  scope(principal: AuthenticatedPrincipal) {
    return principal.role === UserRole.administrador ? {} : { createdById: principal.id };
  }

  async assertAssignable(principal: AuthenticatedPrincipal, assignedUserId?: string): Promise<string | null> {
    if (principal.role !== UserRole.administrador) return principal.id;
    if (!assignedUserId) return null;
    const account = await this.psdel.user.findFirst({ where: { id: assignedUserId, area: ProgramArea.PSDEL, role: UserRole.user, isActive: true }, select: { id: true } });
    if (!account) throw new ForbiddenException("Sólo puedes asignar registros a una cuenta PSDEL habilitada.");
    return account.id;
  }

  async audit(principal: AuthenticatedPrincipal, action: string, entity: string, entityId: string, db: Prisma.TransactionClient = this.psdel): Promise<void> {
    await db.psdelAuditLog.create({ data: { actorId: principal.id, action, entity, entityId } });
  }
}
