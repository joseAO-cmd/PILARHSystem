import { BadRequestException, Injectable, UnauthorizedException } from "@nestjs/common";
import { ProgramArea, UserRole } from "../../generated/prisma/client.js";
import { PrismaService } from "./prisma.service.js";
import { PsdelPrismaService } from "./psdel-prisma.service.js";
import { AuthStore, type AuthUser, type ResetToken, type StoredSession } from "../../modules/auth/auth-store.js";

@Injectable()
export class PrismaAuthStore extends AuthStore {
  constructor(private readonly prisma: PrismaService, private readonly psdel: PsdelPrismaService) { super(); }

  areas(): ProgramArea[] { return this.psdel.isConfigured() ? ["CADE", "PSDEL"] : ["CADE"]; }

  async findByEmail(area: ProgramArea, email: string): Promise<AuthUser | null> {
    if (area === "CADE") {
      const row = await this.prisma.user.findUnique({ where: { email } });
      return row ? this.asCadeUser(row) : null;
    }
    if (!this.psdel.isConfigured()) return null;
    const row = await this.psdel.user.findUnique({ where: { email } });
    return row ? this.asPsdelUser(row) : null;
  }

  async findSession(area: ProgramArea, id: string): Promise<StoredSession | null> {
    if (area === "CADE") {
      const row = await this.prisma.userSession.findUnique({ where: { id }, include: { user: true } });
      return row ? { ...row, user: this.asCadeUser(row.user) } : null;
    }
    const row = await this.psdel.userSession.findUnique({ where: { id }, include: { user: true } });
    return row ? { ...row, user: this.asPsdelUser(row.user) } : null;
  }

  async deleteSession(area: ProgramArea, id: string): Promise<void> {
    const where = { id };
    if (area === "CADE") await this.prisma.userSession.deleteMany({ where });
    else await this.psdel.userSession.deleteMany({ where });
  }

  async touchSession(area: ProgramArea, id: string, now: Date): Promise<boolean> {
    const query = { where: { id, revokedAt: null, expiresAt: { gt: now } }, data: { lastSeenAt: now } };
    return Boolean((area === "CADE" ? await this.prisma.userSession.updateMany(query) : await this.psdel.userSession.updateMany(query)).count);
  }

  async createSession(user: AuthUser, id: string, expiresAt: Date, now: Date): Promise<void> {
    const data = { id, userId: user.id, credentialVersion: user.credentialVersion, expiresAt, lastSeenAt: now };
    const event = { userId: user.id, event: "login_succeeded" };
    if (user.area === "CADE") await this.prisma.$transaction([this.prisma.userSession.create({ data }), this.prisma.securityEvent.create({ data: event })]);
    else await this.psdel.$transaction([this.psdel.userSession.create({ data }), this.psdel.securityEvent.create({ data: event })]);
  }

  async logout(area: ProgramArea, userId: string, id: string): Promise<void> {
    const where = { id, userId };
    const data = { userId, event: "logout" };
    if (area === "CADE") await this.prisma.$transaction([this.prisma.userSession.deleteMany({ where }), this.prisma.securityEvent.create({ data })]);
    else await this.psdel.$transaction([this.psdel.userSession.deleteMany({ where }), this.psdel.securityEvent.create({ data })]);
  }

  async updateProfile(user: AuthUser, displayName: string): Promise<AuthUser | null> {
    return this.prisma.$transaction(async tx => {
      const row = await tx.user.updateManyAndReturn({
        where: { id: user.id, area: "CADE", role: "administrador_general", isActive: true, credentialVersion: user.credentialVersion },
        data: { displayName },
      });
      if (!row[0]) return null;
      await tx.securityEvent.create({ data: { userId: user.id, event: "profile_updated" } });
      return this.asCadeUser(row[0]);
    });
  }

  changePassword(user: AuthUser, hash: string, version: number, id: string, expiresAt: Date, now: Date, temporary: boolean) {
    return user.area === "CADE" ? this.changeCadePassword(user, hash, version, id, expiresAt, now, temporary) : this.changePsdelPassword(user, hash, version, id, expiresAt, now, temporary);
  }

  requestReset(user: AuthUser, hash: string, expiresAt: Date) {
    return user.area === "CADE" ? this.requestCadeReset(user.id, hash, expiresAt) : this.requestPsdelReset(user.id, hash, expiresAt);
  }

  async findReset(area: ProgramArea, tokenHash: string): Promise<ResetToken | null> {
    const query = { where: { tokenHash }, include: { user: true } } as const;
    if (area === "CADE") {
      const row = await this.prisma.passwordResetToken.findUnique(query);
      return row ? this.asCadeReset(row) : null;
    }
    const row = await this.psdel.passwordResetToken.findUnique(query);
    return row ? this.asPsdelReset(row) : null;
  }

  async deleteReset(area: ProgramArea, tokenHash: string): Promise<void> {
    const where = { tokenHash, usedAt: null };
    if (area === "CADE") await this.prisma.passwordResetToken.deleteMany({ where });
    else await this.psdel.passwordResetToken.deleteMany({ where });
  }

  completeReset(reset: ResetToken, hash: string, now: Date) {
    return reset.user.area === "CADE" ? this.completeCadeReset(reset, hash, now) : this.completePsdelReset(reset, hash, now);
  }

  async findUser(area: ProgramArea, id: string): Promise<AuthUser | null> {
    if (area === ProgramArea.CADE) {
      const user = await this.prisma.user.findUnique({ where: { id } });
      return user ? this.asCadeUser(user) : null;
    }
    const user = await this.psdel.user.findUnique({ where: { id } });
    return user ? this.asPsdelUser(user) : null;
  }

  async recordSecurityEvent(area: ProgramArea, userId: string | undefined, event: string): Promise<void> {
    if (area === ProgramArea.CADE) await this.prisma.securityEvent.create({ data: { userId, event } });
    else if (this.psdel.isConfigured()) await this.psdel.securityEvent.create({ data: { userId, event } });
  }

  private async changeCadePassword(user: AuthUser, passwordHash: string, credentialVersion: number, sessionId: string, expiresAt: Date, now: Date, requireTemporaryChange: boolean): Promise<AuthUser> {
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.user.updateMany({ where: { id: user.id, isActive: true, credentialVersion, mustChangePassword: requireTemporaryChange }, data: { passwordHash, mustChangePassword: false, passwordChangedAt: now, credentialVersion: { increment: 1 }, resetVersion: { increment: 1 } } });
      if (!result.count) throw new UnauthorizedException("La sesión no es válida o venció.");
      const fresh = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
      await tx.userSession.deleteMany({ where: { userId: user.id } });
      await tx.userSession.create({ data: { id: sessionId, userId: user.id, credentialVersion: fresh.credentialVersion, expiresAt, lastSeenAt: now } });
      await tx.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } });
      await tx.securityEvent.create({ data: { userId: user.id, event: "password_changed" } });
      return this.asCadeUser(fresh);
    });
  }

  private async changePsdelPassword(user: AuthUser, passwordHash: string, credentialVersion: number, sessionId: string, expiresAt: Date, now: Date, requireTemporaryChange: boolean): Promise<AuthUser> {
    return this.psdel.$transaction(async (tx) => {
      const result = await tx.user.updateMany({ where: { id: user.id, isActive: true, credentialVersion, mustChangePassword: requireTemporaryChange }, data: { passwordHash, mustChangePassword: false, passwordChangedAt: now, credentialVersion: { increment: 1 }, resetVersion: { increment: 1 } } });
      if (!result.count) throw new UnauthorizedException("La sesión no es válida o venció.");
      const fresh = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
      await tx.userSession.deleteMany({ where: { userId: user.id } });
      await tx.userSession.create({ data: { id: sessionId, userId: user.id, credentialVersion: fresh.credentialVersion, expiresAt, lastSeenAt: now } });
      await tx.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } });
      await tx.securityEvent.create({ data: { userId: user.id, event: "password_changed" } });
      return this.asPsdelUser(fresh);
    });
  }

  private async requestCadeReset(userId: string, tokenHash: string, expiresAt: Date): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({ where: { id: userId, isActive: true }, data: { resetVersion: { increment: 1 } }, select: { resetVersion: true } });
      await tx.passwordResetToken.deleteMany({ where: { userId, usedAt: null } });
      await tx.passwordResetToken.create({ data: { userId, tokenHash, generation: user.resetVersion, expiresAt } });
      await tx.securityEvent.create({ data: { userId, event: "password_reset_requested" } });
      return user.resetVersion;
    });
  }

  private async requestPsdelReset(userId: string, tokenHash: string, expiresAt: Date): Promise<number> {
    return this.psdel.$transaction(async (tx) => {
      const user = await tx.user.update({ where: { id: userId, isActive: true }, data: { resetVersion: { increment: 1 } }, select: { resetVersion: true } });
      await tx.passwordResetToken.deleteMany({ where: { userId, usedAt: null } });
      await tx.passwordResetToken.create({ data: { userId, tokenHash, generation: user.resetVersion, expiresAt } });
      await tx.securityEvent.create({ data: { userId, event: "password_reset_requested" } });
      return user.resetVersion;
    });
  }

  private async completeCadeReset(reset: ResetToken, passwordHash: string, now: Date): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({ where: { id: reset.id, userId: reset.userId, generation: reset.generation, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
      if (!consumed.count) throw new BadRequestException("El enlace venció o ya fue utilizado. Solicita uno nuevo.");
      const changed = await tx.user.updateMany({ where: { id: reset.userId, isActive: true, resetVersion: reset.generation }, data: { passwordHash, mustChangePassword: false, passwordChangedAt: now, credentialVersion: { increment: 1 }, resetVersion: { increment: 1 } } });
      if (!changed.count) throw new BadRequestException("El enlace venció o ya fue utilizado. Solicita uno nuevo.");
      await tx.userSession.deleteMany({ where: { userId: reset.userId } });
      await tx.passwordResetToken.deleteMany({ where: { userId: reset.userId, id: { not: reset.id } } });
      await tx.securityEvent.create({ data: { userId: reset.userId, event: "password_reset_completed" } });
    });
  }

  private async completePsdelReset(reset: ResetToken, passwordHash: string, now: Date): Promise<void> {
    await this.psdel.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({ where: { id: reset.id, userId: reset.userId, generation: reset.generation, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
      if (!consumed.count) throw new BadRequestException("El enlace venció o ya fue utilizado. Solicita uno nuevo.");
      const changed = await tx.user.updateMany({ where: { id: reset.userId, isActive: true, resetVersion: reset.generation }, data: { passwordHash, mustChangePassword: false, passwordChangedAt: now, credentialVersion: { increment: 1 }, resetVersion: { increment: 1 } } });
      if (!changed.count) throw new BadRequestException("El enlace venció o ya fue utilizado. Solicita uno nuevo.");
      await tx.userSession.deleteMany({ where: { userId: reset.userId } });
      await tx.passwordResetToken.deleteMany({ where: { userId: reset.userId, id: { not: reset.id } } });
      await tx.securityEvent.create({ data: { userId: reset.userId, event: "password_reset_completed" } });
    });
  }

  private asCadeUser<T extends { id: string; email: string; displayName?: string | null; passwordHash: string; role: UserRole; area: ProgramArea; isActive: boolean; mustChangePassword: boolean; credentialVersion: number; resetVersion: number }>(user: T): AuthUser {
    return { ...user, area: ProgramArea.CADE };
  }

  private asPsdelUser<T extends { id: string; email: string; passwordHash: string; role: string; isActive: boolean; mustChangePassword: boolean; credentialVersion: number; resetVersion: number }>(user: T): AuthUser {
    return { ...user, role: user.role as UserRole, area: ProgramArea.PSDEL };
  }

  private asCadeReset<T extends { id: string; userId: string; tokenHash: string; generation: number; expiresAt: Date; usedAt: Date | null; user: Parameters<PrismaAuthStore["asCadeUser"]>[0] }>(reset: T): ResetToken {
    return { id: reset.id, userId: reset.userId, tokenHash: reset.tokenHash, generation: reset.generation, expiresAt: reset.expiresAt, usedAt: reset.usedAt, user: this.asCadeUser(reset.user) };
  }

  private asPsdelReset<T extends { id: string; userId: string; tokenHash: string; generation: number; expiresAt: Date; usedAt: Date | null; user: Parameters<PrismaAuthStore["asPsdelUser"]>[0] }>(reset: T): ResetToken {
    return { id: reset.id, userId: reset.userId, tokenHash: reset.tokenHash, generation: reset.generation, expiresAt: reset.expiresAt, usedAt: reset.usedAt, user: this.asPsdelUser(reset.user) };
  }
}
