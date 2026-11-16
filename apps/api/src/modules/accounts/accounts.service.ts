import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { ProgramArea, UserRole } from "../../generated/prisma/client.js";
import { PrismaService } from "../../infrastructure/database/prisma.service.js";
import { PsdelPrismaService } from "../../infrastructure/database/psdel-prisma.service.js";
import { ProgramArea as PsdelArea, UserRole as PsdelUserRole } from "../../generated/psdel/client.js";
import { PasswordHasherService } from "../auth/password-hasher.service.js";
import { RecordAccessPolicy } from "../auth/record-access.policy.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import type { ListAccountsQueryDto } from "./accounts.dto.js";

const publicAccountSelect = {
  id: true,
  email: true,
  role: true,
  area: true,
  isActive: true,
  mustChangePassword: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly psdel: PsdelPrismaService,
    private readonly hasher: PasswordHasherService,
    private readonly accessPolicy: RecordAccessPolicy,
  ) {}

  async list(principal: AuthenticatedPrincipal, query: ListAccountsQueryDto) {
    this.assertCanManage(principal, principal.area);
    const pageSize = 20;
    const search = query.search.trim();
    const filters = { ...(query.status === "all" ? {} : { isActive: query.status === "active" }), ...(search ? { email: { contains: search, mode: "insensitive" as const } } : {}) };
    if (principal.area === ProgramArea.CADE) {
      const where = { area: ProgramArea.CADE, ...filters };
      const [items, total] = await this.prisma.$transaction([
        this.prisma.user.findMany({ where, select: publicAccountSelect, orderBy: [{ role: "asc" }, { email: "asc" }], skip: (query.page - 1) * pageSize, take: pageSize }),
        this.prisma.user.count({ where }),
      ]);
      return { items, total, page: query.page, pageSize };
    }
    this.psdel.assertConfigured();
    const where = { area: PsdelArea.PSDEL, ...filters };
    const [items, total] = await this.psdel.$transaction([
      this.psdel.user.findMany({ where, select: publicAccountSelect, orderBy: [{ role: "asc" }, { email: "asc" }], skip: (query.page - 1) * pageSize, take: pageSize }),
      this.psdel.user.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize };
  }

  async listAssignableUsers(principal: AuthenticatedPrincipal) {
    this.assertCanManage(principal, principal.area);
    if (principal.area === ProgramArea.CADE) return this.prisma.user.findMany({ where: { area: ProgramArea.CADE, role: UserRole.user, isActive: true }, select: { id: true, email: true }, orderBy: { email: "asc" } });
    return this.psdel.user.findMany({ where: { area: PsdelArea.PSDEL, role: PsdelUserRole.user, isActive: true }, select: { id: true, email: true }, orderBy: { email: "asc" } });
  }

  async create(principal: AuthenticatedPrincipal, email: string) {
    this.assertCanManage(principal, principal.area);
    const temporaryPassword = randomBytes(32).toString("base64url");
    const passwordHash = await this.hasher.hash(temporaryPassword);
    if (await this.emailExists(principal.area, email)) throw new ConflictException("Ya existe una cuenta con ese correo en tu ámbito.");
    try {
      const account = principal.area === ProgramArea.CADE
        ? await this.prisma.$transaction(async (tx) => {
          const created = await tx.user.create({ data: { email, passwordHash, role: UserRole.user, area: principal.area, mustChangePassword: true }, select: publicAccountSelect });
          await tx.securityEvent.create({ data: { userId: created.id, actorUserId: principal.id, event: "account_created", details: { area: principal.area, role: UserRole.user } } });
          return created;
        })
        : await this.psdel.$transaction(async (tx) => {
          const created = await tx.user.create({ data: { email, passwordHash, role: UserRole.user, area: ProgramArea.PSDEL, mustChangePassword: true }, select: publicAccountSelect });
          await tx.securityEvent.create({ data: { userId: created.id, actorUserId: principal.id, event: "account_created", details: { area: ProgramArea.PSDEL, role: UserRole.user } } });
          return created;
        });
      return { account, temporaryPassword };
    } catch (error) {
      if (this.isUniqueViolation(error)) throw new ConflictException("Ya existe una cuenta con ese correo.");
      throw error;
    }
  }

  async updateEmail(principal: AuthenticatedPrincipal, id: string, email: string) {
    const current = await this.findManagedAccount(principal, id);
    if (email !== current.email && await this.emailExists(principal.area, email)) throw new ConflictException("Ya existe una cuenta con ese correo en tu ámbito.");
    try {
      return principal.area === ProgramArea.CADE
        ? await this.prisma.$transaction(async (tx) => {
          const updated = await tx.user.update({ where: { id }, data: { email }, select: publicAccountSelect });
          await tx.securityEvent.create({ data: { userId: id, actorUserId: principal.id, event: "account_email_changed", details: { previousEmail: current.email, newEmail: email } } });
          return updated;
        })
        : await this.psdel.$transaction(async (tx) => {
          const updated = await tx.user.update({ where: { id }, data: { email }, select: publicAccountSelect });
          await tx.securityEvent.create({ data: { userId: id, actorUserId: principal.id, event: "account_email_changed", details: { previousEmail: current.email, newEmail: email } } });
          return updated;
        });
    } catch (error) {
      if (this.isUniqueViolation(error)) throw new ConflictException("Ya existe una cuenta con ese correo.");
      throw error;
    }
  }

  async setActive(principal: AuthenticatedPrincipal, id: string, isActive: boolean) {
    await this.findManagedAccount(principal, id);
    if (principal.area === ProgramArea.PSDEL) return this.setPsdelActive(principal, id, isActive);
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.user.updateMany({
        where: { id, area: principal.area, role: UserRole.user },
        data: { isActive, credentialVersion: { increment: 1 }, resetVersion: { increment: 1 } },
      });
      if (!changed.count) throw new NotFoundException("No se encontró la cuenta en tu ámbito.");
      if (!isActive) await tx.userSession.deleteMany({ where: { userId: id } });
      await tx.passwordResetToken.deleteMany({ where: { userId: id } });
      const account = await tx.user.findUniqueOrThrow({ where: { id }, select: publicAccountSelect });
      await tx.securityEvent.create({
        data: { userId: id, actorUserId: principal.id, event: isActive ? "account_reactivated" : "account_disabled", details: { area: principal.area } },
      });
      return account;
    });
  }

  async resetStandardUserPassword(principal: AuthenticatedPrincipal, id: string) {
    await this.findManagedAccount(principal, id);
    const temporaryPassword = randomBytes(32).toString("base64url");
    const passwordHash = await this.hasher.hash(temporaryPassword);
    if (principal.area === ProgramArea.PSDEL) {
      const account = await this.psdel.$transaction(async (tx) => {
        const changed = await tx.user.updateMany({ where: { id, area: ProgramArea.PSDEL, role: UserRole.user, isActive: true }, data: { passwordHash, mustChangePassword: true, passwordChangedAt: null, credentialVersion: { increment: 1 }, resetVersion: { increment: 1 } } });
        if (!changed.count) throw new NotFoundException("No se encontró una cuenta habilitada en tu ámbito.");
        await tx.userSession.deleteMany({ where: { userId: id } });
        await tx.passwordResetToken.deleteMany({ where: { userId: id } });
        const updated = await tx.user.findUniqueOrThrow({ where: { id }, select: publicAccountSelect });
        await tx.securityEvent.create({ data: { userId: id, actorUserId: principal.id, event: "account_password_reset_by_admin", details: { area: ProgramArea.PSDEL, mustChangePassword: true } } });
        return updated;
      });
      return { account, temporaryPassword };
    }
    const account = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.user.updateMany({
        where: { id, area: principal.area, role: UserRole.user, isActive: true },
        data: {
          passwordHash,
          mustChangePassword: true,
          passwordChangedAt: null,
          credentialVersion: { increment: 1 },
          resetVersion: { increment: 1 },
        },
      });
      if (!changed.count) throw new NotFoundException("No se encontró una cuenta habilitada en tu ámbito.");
      await tx.userSession.deleteMany({ where: { userId: id } });
      await tx.passwordResetToken.deleteMany({ where: { userId: id } });
      const updated = await tx.user.findUniqueOrThrow({ where: { id }, select: publicAccountSelect });
      await tx.securityEvent.create({
        data: { userId: id, actorUserId: principal.id, event: "account_password_reset_by_admin", details: { area: principal.area, mustChangePassword: true } },
      });
      return updated;
    });
    return { account, temporaryPassword };
  }

  private async findManagedAccount(principal: AuthenticatedPrincipal, id: string) {
    this.assertCanManage(principal, principal.area);
    const account = principal.area === ProgramArea.CADE
      ? await this.prisma.user.findFirst({ where: { id, area: principal.area } })
      : await this.psdel.user.findFirst({ where: { id, area: ProgramArea.PSDEL } });
    if (!account) throw new NotFoundException("No se encontró la cuenta en tu ámbito.");
    if (account.role !== UserRole.user) throw new ForbiddenException("Las cuentas administradoras se gestionan mediante configuración protegida.");
    return account;
  }

  private assertCanManage(principal: AuthenticatedPrincipal, targetArea: ProgramArea): void {
    if (!this.accessPolicy.canManageAccount(principal, targetArea)) {
      throw new ForbiddenException("No tienes permiso para administrar cuentas de este ámbito.");
    }
  }

  private isUniqueViolation(error: unknown): boolean {
    return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
  }

  private async emailExists(area: ProgramArea, email: string): Promise<boolean> {
    if (area === ProgramArea.CADE) return Boolean(await this.prisma.user.findUnique({ where: { email }, select: { id: true } }));
    this.psdel.assertConfigured();
    return Boolean(await this.psdel.user.findUnique({ where: { email }, select: { id: true } }));
  }

  private async setPsdelActive(principal: AuthenticatedPrincipal, id: string, isActive: boolean) {
    return this.psdel.$transaction(async (tx) => {
      const changed = await tx.user.updateMany({ where: { id, area: ProgramArea.PSDEL, role: UserRole.user }, data: { isActive, credentialVersion: { increment: 1 }, resetVersion: { increment: 1 } } });
      if (!changed.count) throw new NotFoundException("No se encontró la cuenta en tu ámbito.");
      if (!isActive) await tx.userSession.deleteMany({ where: { userId: id } });
      await tx.passwordResetToken.deleteMany({ where: { userId: id } });
      const account = await tx.user.findUniqueOrThrow({ where: { id }, select: publicAccountSelect });
      await tx.securityEvent.create({ data: { userId: id, actorUserId: principal.id, event: isActive ? "account_reactivated" : "account_disabled", details: { area: ProgramArea.PSDEL } } });
      return account;
    });
  }
}
