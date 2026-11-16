import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { createHash } from "node:crypto";
import { PrismaService } from "../../infrastructure/database/prisma.service.js";
import { PsdelPrismaService } from "../../infrastructure/database/psdel-prisma.service.js";
import { ALLOW_PENDING_PASSWORD_KEY, IS_PUBLIC_KEY, REQUIRED_ROLES_KEY } from "./auth.decorators.js";
import { sessionCookieValue } from "./session-cookie.js";
import type { AuthenticatedRequest } from "./auth.types.js";
import { ProgramArea, UserRole } from "../../generated/prisma/client.js";

function digestSession(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

@Injectable()
export class AuthSessionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly prisma: PrismaService, private readonly psdel: PsdelPrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const handler = context.getHandler();
    const controller = context.getClass();
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, controller])) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const rawCookie = sessionCookieValue(request.headers.cookie);
    if (!rawCookie || !/^[A-Za-z0-9_-]{43}$/.test(rawCookie)) {
      throw new UnauthorizedException("La sesión no es válida o venció.");
    }

    const id = digestSession(rawCookie);
    const now = new Date();
    const idleLimit = Number(process.env.AUTH_SESSION_IDLE_MINUTES ?? 60) * 60 * 1000;
    const cadeSession = await this.prisma.userSession.findUnique({ where: { id }, include: { user: true } });
    const psdelSession = !cadeSession && process.env.PSDEL_DATABASE_URL
      ? await this.psdel.userSession.findUnique({ where: { id }, include: { user: true } })
      : null;
    const area = cadeSession ? ProgramArea.CADE : ProgramArea.PSDEL;
    const session = cadeSession ?? psdelSession;

    if (!session || session.revokedAt || session.expiresAt <= now || now.getTime() - session.lastSeenAt.getTime() > idleLimit) {
      if (session) await this.deleteSession(area, id);
      throw new UnauthorizedException("La sesión no es válida o venció.");
    }

    if (!session.user.isActive || session.credentialVersion !== session.user.credentialVersion) {
      await this.deleteSession(area, id);
      throw new UnauthorizedException("La sesión no es válida o venció.");
    }

    const principal = {
      id: session.user.id,
      email: session.user.email,
      role: session.user.role as UserRole,
      area,
      mustChangePassword: session.user.mustChangePassword,
      credentialVersion: session.user.credentialVersion,
    };
    request.auth = principal;
    request.authSession = { id, createdAt: session.createdAt, expiresAt: session.expiresAt };

    const roles = this.reflector.getAllAndOverride<Array<typeof session.user.role>>(REQUIRED_ROLES_KEY, [handler, controller]);
    if (roles?.length && !roles.includes(principal.role)) throw new ForbiddenException("No tienes permiso para realizar esta acción.");

    const mayChangeTemporaryPassword = this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD_KEY, [handler, controller]);
    if (principal.mustChangePassword && !mayChangeTemporaryPassword) {
      throw new ForbiddenException({ code: "PASSWORD_CHANGE_REQUIRED", message: "Debes cambiar tu contraseña antes de continuar." });
    }

    if (now.getTime() - session.lastSeenAt.getTime() > 60_000) {
      const touched = area === ProgramArea.CADE
        ? await this.prisma.userSession.updateMany({ where: { id, revokedAt: null, expiresAt: { gt: now } }, data: { lastSeenAt: now } })
        : await this.psdel.userSession.updateMany({ where: { id, revokedAt: null, expiresAt: { gt: now } }, data: { lastSeenAt: now } });
      if (!touched.count) throw new UnauthorizedException("La sesión no es válida o venció.");
    }

    return true;
  }

  private async deleteSession(area: ProgramArea, id: string): Promise<void> {
    if (area === ProgramArea.CADE) await this.prisma.userSession.deleteMany({ where: { id } });
    else await this.psdel.userSession.deleteMany({ where: { id } });
  }
}
