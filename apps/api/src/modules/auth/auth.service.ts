import { BadRequestException, ForbiddenException, Injectable, OnModuleInit, UnauthorizedException } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { ProgramArea, UserRole } from "../../generated/prisma/client.js";
import { loadApiEnvironment } from "../../config/environment.js";
import { PrismaService } from "../../infrastructure/database/prisma.service.js";
import { PasswordResetMailerService } from "./password-reset-mailer.service.js";
import { PasswordHasherService } from "./password-hasher.service.js";
import { sessionCookieValue } from "./session-cookie.js";
import type { AuthenticatedPrincipal, AuthenticatedRequest } from "./auth.types.js";

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const SAFE_CREDENTIAL_ERROR = "El correo o la contraseña no son correctos.";

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function normalizeEmail(value: string): string {
  return value.trim().normalize("NFC").toLowerCase();
}

function accountView(user: {
  id: string;
  email: string;
  role: UserRole;
  area: ProgramArea;
  mustChangePassword: boolean;
}) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    area: user.area,
    mustChangePassword: user.mustChangePassword,
  };
}

@Injectable()
export class AuthService implements OnModuleInit {
  private dummyPasswordHash = "";

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasherService,
    private readonly mailer: PasswordResetMailerService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyPasswordHash = await this.passwordHasher.hash(randomBytes(32).toString("base64url"));
  }

  async login(emailValue: string, password: string, request: AuthenticatedRequest) {
    const email = normalizeEmail(emailValue);
    const user = await this.prisma.user.findUnique({ where: { email } });
    const valid = await this.passwordHasher.verify(user?.passwordHash ?? this.dummyPasswordHash, password);

    if (!user || !valid || !user.isActive) {
      await this.prisma.securityEvent.create({ data: { userId: user?.id, event: "login_failed" } });
      throw new UnauthorizedException(SAFE_CREDENTIAL_ERROR);
    }

    // Remove any old browser session before issuing a fresh secret to prevent session fixation.
    const oldToken = sessionCookieValue(request.headers.cookie);
    if (oldToken && /^[A-Za-z0-9_-]{43}$/.test(oldToken)) {
      await this.prisma.userSession.deleteMany({ where: { id: digest(oldToken) } });
    }

    const token = randomBytes(32).toString("base64url");
    const id = digest(token);
    const now = new Date();
    const environment = loadApiEnvironment();
    const expiresAt = new Date(now.getTime() + environment.sessionAbsoluteHours * 60 * 60 * 1000);
    await this.prisma.$transaction([
      this.prisma.userSession.create({
        data: { id, userId: user.id, credentialVersion: user.credentialVersion, expiresAt, lastSeenAt: now },
      }),
      this.prisma.securityEvent.create({ data: { userId: user.id, event: "login_succeeded" } }),
    ]);

    return { token, maxAge: expiresAt.getTime() - now.getTime(), user: accountView(user) };
  }

  async logout(request: AuthenticatedRequest): Promise<void> {
    const id = request.authSession?.id;
    if (id) {
      await this.prisma.$transaction([
        this.prisma.userSession.deleteMany({ where: { id } }),
        this.prisma.securityEvent.create({ data: { userId: request.auth?.id, event: "logout" } }),
      ]);
    }
  }

  getCurrentUser(principal: AuthenticatedPrincipal) {
    return accountView(principal);
  }

  async changePassword(
    principal: AuthenticatedPrincipal,
    request: AuthenticatedRequest,
    currentPassword: string,
    newPassword: string,
    requireTemporaryChange: boolean,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: principal.id } });
    if (!user || !user.isActive || user.credentialVersion !== principal.credentialVersion) {
      throw new UnauthorizedException("La sesión no es válida o venció.");
    }
    if (requireTemporaryChange !== user.mustChangePassword) {
      throw new ForbiddenException("No se puede completar este cambio desde el estado actual de la cuenta.");
    }
    if (!await this.passwordHasher.verify(user.passwordHash, currentPassword)) {
      throw new UnauthorizedException("No se pudo validar la contraseña actual.");
    }
    if (await this.passwordHasher.verify(user.passwordHash, newPassword)) {
      throw new BadRequestException("La contraseña nueva debe ser distinta de la actual.");
    }

    const newHash = await this.passwordHasher.hash(newPassword);
    const now = new Date();
    const token = randomBytes(32).toString("base64url");
    const sessionId = digest(token);
    const environment = loadApiEnvironment();
    const expiresAt = new Date(now.getTime() + environment.sessionAbsoluteHours * 60 * 60 * 1000);

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: { id: user.id, isActive: true, credentialVersion: principal.credentialVersion },
        data: {
          passwordHash: newHash,
          mustChangePassword: false,
          passwordChangedAt: now,
          credentialVersion: { increment: 1 },
          resetVersion: { increment: 1 },
        },
      });
      if (!result.count) throw new UnauthorizedException("La sesión no es válida o venció.");
      const freshUser = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
      await tx.userSession.deleteMany({ where: { userId: user.id } });
      await tx.userSession.create({
        data: { id: sessionId, userId: user.id, credentialVersion: freshUser.credentialVersion, expiresAt, lastSeenAt: now },
      });
      await tx.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } });
      await tx.securityEvent.create({ data: { userId: user.id, event: "password_changed" } });
      return accountView(freshUser);
    });

    return { token, maxAge: expiresAt.getTime() - now.getTime(), user: updated };
  }

  async requestPasswordReset(emailValue: string): Promise<void> {
    const email = normalizeEmail(emailValue);
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user?.isActive || user.role !== UserRole.administrador || !this.mailer.isAvailableFor(user.area)) return;

    const token = randomBytes(32).toString("base64url");
    const tokenHash = digest(token);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

    await this.prisma.$transaction(async (tx) => {
      const freshUser = await tx.user.update({
        where: { id: user.id, isActive: true },
        data: { resetVersion: { increment: 1 } },
        select: { resetVersion: true },
      });
      await tx.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } });
      await tx.passwordResetToken.create({
        data: { userId: user.id, tokenHash, generation: freshUser.resetVersion, expiresAt },
      });
      await tx.securityEvent.create({ data: { userId: user.id, event: "password_reset_requested" } });
    });

    // Do not expose mail delivery latency or delivery failures in the uniform API response.
    void this.mailer.sendPasswordReset(user.area, token).catch(async () => {
      await this.prisma.passwordResetToken.deleteMany({ where: { tokenHash, usedAt: null } }).catch(() => undefined);
    });
  }

  async completePasswordReset(token: string, newPassword: string): Promise<void> {
    const now = new Date();
    const tokenHash = digest(token);
    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!resetToken || resetToken.usedAt || resetToken.expiresAt <= now || !resetToken.user.isActive || resetToken.user.role !== UserRole.administrador || resetToken.generation !== resetToken.user.resetVersion) {
      throw new BadRequestException("El enlace venció o ya fue utilizado. Solicita uno nuevo.");
    }
    if (await this.passwordHasher.verify(resetToken.user.passwordHash, newPassword)) {
      throw new BadRequestException("La contraseña nueva debe ser distinta de la actual.");
    }

    const passwordHash = await this.passwordHasher.hash(newPassword);
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: resetToken.id, userId: resetToken.userId, generation: resetToken.generation, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (!consumed.count) throw new BadRequestException("El enlace venció o ya fue utilizado. Solicita uno nuevo.");

      const changed = await tx.user.updateMany({
        where: { id: resetToken.userId, isActive: true, resetVersion: resetToken.generation },
        data: {
          passwordHash,
          mustChangePassword: false,
          passwordChangedAt: now,
          credentialVersion: { increment: 1 },
          resetVersion: { increment: 1 },
        },
      });
      if (!changed.count) throw new BadRequestException("El enlace venció o ya fue utilizado. Solicita uno nuevo.");
      await tx.userSession.deleteMany({ where: { userId: resetToken.userId } });
      await tx.passwordResetToken.deleteMany({ where: { userId: resetToken.userId, id: { not: resetToken.id } } });
      await tx.securityEvent.create({ data: { userId: resetToken.userId, event: "password_reset_completed" } });
    });
  }
}
