import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ALLOW_PENDING_PASSWORD_KEY, GENERAL_ADMIN_ACCESS_KEY, IS_PUBLIC_KEY, REQUIRED_ROLES_KEY } from "./auth.decorators.js";
import { sessionCookieValue } from "./session-cookie.js";
import { SessionService } from "./session.service.js";
import { routeAccess } from "./route-access.policy.js";
import type { AuthenticatedPrincipal, AuthenticatedRequest } from "./auth.types.js";

@Injectable()
export class AuthSessionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const handler = context.getHandler();
    const targets = [handler, context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const { principal, session, lastSeenAt, now } = await this.sessions.resolve(sessionCookieValue(request.headers.cookie) ?? undefined);
    const access = routeAccess(
      principal, request.method,
      this.reflector.get<AuthenticatedPrincipal["area"] | "session">(GENERAL_ADMIN_ACCESS_KEY, handler),
      this.reflector.getAllAndOverride<AuthenticatedPrincipal["role"][]>(REQUIRED_ROLES_KEY, targets) ?? [],
      this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD_KEY, targets) ?? false,
    );
    if (access.outcome === "password_required") throw new ForbiddenException({ code: "PASSWORD_CHANGE_REQUIRED", message: "Debes cambiar tu contraseña antes de continuar." });
    if (access.outcome === "analysis_only") throw new ForbiddenException("El Administrador General solo tiene acceso a los módulos de análisis y su perfil.");
    if (access.outcome !== "allowed") throw new ForbiddenException("No tienes permiso para realizar esta acción.");

    await this.sessions.touch(principal.area, session.id, lastSeenAt, now);
    request.auth = access.principal;
    request.authSession = session;
    return true;
  }
}
