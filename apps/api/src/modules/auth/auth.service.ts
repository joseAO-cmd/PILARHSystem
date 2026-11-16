import { BadRequestException, ForbiddenException, Injectable, OnModuleInit, UnauthorizedException } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { ProgramArea, UserRole } from "../../generated/prisma/client.js";
import { loadApiEnvironment } from "../../config/environment.js";
import { PrismaService } from "../../infrastructure/database/prisma.service.js";
import { PsdelPrismaService } from "../../infrastructure/database/psdel-prisma.service.js";
import { PasswordResetMailerService } from "./password-reset-mailer.service.js";
import { PasswordHasherService } from "./password-hasher.service.js";
import { sessionCookieValue } from "./session-cookie.js";
import type { AuthenticatedPrincipal, AuthenticatedRequest } from "./auth.types.js";

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const SAFE_CREDENTIAL_ERROR = "El correo o la contraseña no son correctos.";

type AuthUser = {
  id: string; email: string; passwordHash: string; role: UserRole; area: ProgramArea; isActive: boolean;
  mustChangePassword: boolean; credentialVersion: number; resetVersion: number;
};
type ResetToken = { id: string; userId: string; tokenHash: string; generation: number; expiresAt: Date; usedAt: Date | null; user: AuthUser };

function digest(value: string): string { return createHash("sha256").update(value).digest("hex"); }
function normalizeEmail(value: string): string { return value.trim().normalize("NFC").toLowerCase(); }

function accountView(user: Pick<AuthUser, "id" | "email" | "role" | "area" | "mustChangePassword">) {
  return { id: user.id, email: user.email, role: user.role, area: user.area, mustChangePassword: user.mustChangePassword };
}

@Injectable()
export class AuthService implements OnModuleInit {
  private dummyPasswordHash = "";

  constructor(
    private readonly prisma: PrismaService,
    private readonly psdel: PsdelPrismaService,
    private readonly passwordHasher: PasswordHasherService,
    private readonly mailer: PasswordResetMailerService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyPasswordHash = await this.passwordHasher.hash(randomBytes(32).toString("base64url"));
  }

  async login(area: ProgramArea, emailValue: string, password: string, request: AuthenticatedRequest) {
    const email = normalizeEmail(emailValue);
    const user = area === ProgramArea.CADE
      ? await this.prisma.user.findUnique({ where: { email } }).then((row) => row ? this.asCadeUser(row) : null)
      : process.env.PSDEL_DATABASE_URL
        ? await this.psdel.user.findUnique({ where: { email } }).then((row) => row ? this.asPsdelUser(row) : null)
        : null;
    const valid = await this.passwordHasher.verify(user?.passwordHash ?? this.dummyPasswordHash, password);
    if (!user || !valid || !user.isActive) {
      if (user) await this.recordSecurityEvent(area, user.id, "login_failed");
      throw new UnauthorizedException(SAFE_CREDENTIAL_ERROR);
    }

    const oldToken = sessionCookieValue(request.headers.cookie);
    if (oldToken && /^[A-Za-z0-9_-]{43}$/.test(oldToken)) await this.removeSessionFromConfiguredStores(digest(oldToken));
    const token = randomBytes(32).toString("base64url");
    const id = digest(token);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + loadApiEnvironment().sessionAbsoluteHours * 60 * 60 * 1000);
    if (area === ProgramArea.CADE) {
      await this.prisma.$transaction([
        this.prisma.userSession.create({ data: { id, userId: user.id, credentialVersion: user.credentialVersion, expiresAt, lastSeenAt: now } }),
        this.prisma.securityEvent.create({ data: { userId: user.id, event: "login_succeeded" } }),
      ]);
    } else {
      this.psdel.assertConfigured();
      await this.psdel.$transaction([
        this.psdel.userSession.create({ data: { id, userId: user.id, credentialVersion: user.credentialVersion, expiresAt, lastSeenAt: now } }),
        this.psdel.securityEvent.create({ data: { userId: user.id, event: "login_succeeded" } }),
      ]);
    }
    return { token, maxAge: expiresAt.getTime() - now.getTime(), user: accountView(user) };
  }

  async logout(request: AuthenticatedRequest): Promise<void> {
    const id = request.authSession?.id;
    const userId = request.auth?.id;
    const area = request.auth?.area;
    if (!id || !userId || !area) return;
    if (area === ProgramArea.CADE) {
      await this.prisma.$transaction([
        this.prisma.userSession.deleteMany({ where: { id } }),
        this.prisma.securityEvent.create({ data: { userId, event: "logout" } }),
      ]);
    } else {
      await this.psdel.$transaction([
        this.psdel.userSession.deleteMany({ where: { id } }),
        this.psdel.securityEvent.create({ data: { userId, event: "logout" } }),
      ]);
    }
  }

  getCurrentUser(principal: AuthenticatedPrincipal) { return accountView(principal); }

  async changePassword(principal: AuthenticatedPrincipal, _request: AuthenticatedRequest, currentPassword: string, newPassword: string, requireTemporaryChange: boolean) {
    const user = await this.findUser(principal.area, principal.id);
    if (!user || !user.isActive || user.credentialVersion !== principal.credentialVersion) throw new UnauthorizedException("La sesión no es válida o venció.");
    if (requireTemporaryChange !== user.mustChangePassword) throw new ForbiddenException("No se puede completar este cambio desde el estado actual de la cuenta.");
    if (!await this.passwordHasher.verify(user.passwordHash, currentPassword)) throw new UnauthorizedException("No se pudo validar la contraseña actual.");
    if (await this.passwordHasher.verify(user.passwordHash, newPassword)) throw new BadRequestException("La contraseña nueva debe ser distinta de la actual.");

    const newHash = await this.passwordHasher.hash(newPassword);
    const now = new Date();
    const token = randomBytes(32).toString("base64url");
    const sessionId = digest(token);
    const expiresAt = new Date(now.getTime() + loadApiEnvironment().sessionAbsoluteHours * 60 * 60 * 1000);
    const updated = principal.area === ProgramArea.CADE
      ? await this.changeCadePassword(user, newHash, principal.credentialVersion, sessionId, expiresAt, now, requireTemporaryChange)
      : await this.changePsdelPassword(user, newHash, principal.credentialVersion, sessionId, expiresAt, now, requireTemporaryChange);
    return { token, maxAge: expiresAt.getTime() - now.getTime(), user: accountView(updated) };
  }

  async requestPasswordReset(area: ProgramArea, emailValue: string): Promise<void> {
    const email = normalizeEmail(emailValue);
    const user = area === ProgramArea.CADE
      ? await this.prisma.user.findUnique({ where: { email } }).then((row) => row ? this.asCadeUser(row) : null)
      : process.env.PSDEL_DATABASE_URL
        ? await this.psdel.user.findUnique({ where: { email } }).then((row) => row ? this.asPsdelUser(row) : null)
        : null;
    if (!user?.isActive || user.role !== UserRole.administrador || !this.mailer.isAvailableFor(user.area)) return;

    const token = randomBytes(32).toString("base64url");
    const tokenHash = digest(token);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
    const freshVersion = area === ProgramArea.CADE
      ? await this.requestCadeReset(user.id, tokenHash, expiresAt)
      : await this.requestPsdelReset(user.id, tokenHash, expiresAt);
    if (!freshVersion) return;
    void this.mailer.sendPasswordReset(area, token).catch(async () => {
      if (area === ProgramArea.CADE) await this.prisma.passwordResetToken.deleteMany({ where: { tokenHash, usedAt: null } }).catch(() => undefined);
      else await this.psdel.passwordResetToken.deleteMany({ where: { tokenHash, usedAt: null } }).catch(() => undefined);
    });
  }

  async completePasswordReset(token: string, newPassword: string): Promise<void> {
    const now = new Date();
    const tokenHash = digest(token);
    const cade = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash }, include: { user: true } });
    const psdel = !cade && process.env.PSDEL_DATABASE_URL
      ? await this.psdel.passwordResetToken.findUnique({ where: { tokenHash }, include: { user: true } })
      : null;
    const reset = cade ? this.asCadeReset(cade) : psdel ? this.asPsdelReset(psdel) : null;
    if (!reset || reset.usedAt || reset.expiresAt <= now || !reset.user.isActive || reset.user.role !== UserRole.administrador || reset.generation !== reset.user.resetVersion) {
      throw new BadRequestException("El enlace venció o ya fue utilizado. Solicita uno nuevo.");
    }
    if (await this.passwordHasher.verify(reset.user.passwordHash, newPassword)) throw new BadRequestException("La contraseña nueva debe ser distinta de la actual.");
    const passwordHash = await this.passwordHasher.hash(newPassword);
    if (reset.user.area === ProgramArea.CADE) await this.completeCadeReset(reset, passwordHash, now);
    else await this.completePsdelReset(reset, passwordHash, now);
  }

  private async findUser(area: ProgramArea, id: string): Promise<AuthUser | null> {
    if (area === ProgramArea.CADE) {
      const user = await this.prisma.user.findUnique({ where: { id } });
      return user ? this.asCadeUser(user) : null;
    }
    const user = await this.psdel.user.findUnique({ where: { id } });
    return user ? this.asPsdelUser(user) : null;
  }

  private async recordSecurityEvent(area: ProgramArea, userId: string | undefined, event: string): Promise<void> {
    if (area === ProgramArea.CADE) await this.prisma.securityEvent.create({ data: { userId, event } });
    else if (process.env.PSDEL_DATABASE_URL) await this.psdel.securityEvent.create({ data: { userId, event } });
  }

  private async removeSessionFromConfiguredStores(id: string): Promise<void> {
    const cade = await this.prisma.userSession.deleteMany({ where: { id } });
    if (!cade.count && process.env.PSDEL_DATABASE_URL) {
      try { await this.psdel.userSession.deleteMany({ where: { id } }); } catch { /* A PSDEL outage does not interrupt a CADE login. */ }
    }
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

  private asCadeUser<T extends { id: string; email: string; passwordHash: string; role: UserRole; area: ProgramArea; isActive: boolean; mustChangePassword: boolean; credentialVersion: number; resetVersion: number }>(user: T): AuthUser {
    return { ...user, area: ProgramArea.CADE };
  }

  private asPsdelUser<T extends { id: string; email: string; passwordHash: string; role: string; isActive: boolean; mustChangePassword: boolean; credentialVersion: number; resetVersion: number }>(user: T): AuthUser {
    return { ...user, role: user.role as UserRole, area: ProgramArea.PSDEL };
  }

  private asCadeReset<T extends { id: string; userId: string; tokenHash: string; generation: number; expiresAt: Date; usedAt: Date | null; user: Parameters<AuthService["asCadeUser"]>[0] }>(reset: T): ResetToken {
    return { id: reset.id, userId: reset.userId, tokenHash: reset.tokenHash, generation: reset.generation, expiresAt: reset.expiresAt, usedAt: reset.usedAt, user: this.asCadeUser(reset.user) };
  }

  private asPsdelReset<T extends { id: string; userId: string; tokenHash: string; generation: number; expiresAt: Date; usedAt: Date | null; user: Parameters<AuthService["asPsdelUser"]>[0] }>(reset: T): ResetToken {
    return { id: reset.id, userId: reset.userId, tokenHash: reset.tokenHash, generation: reset.generation, expiresAt: reset.expiresAt, usedAt: reset.usedAt, user: this.asPsdelUser(reset.user) };
  }
}
