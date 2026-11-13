import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import type { AuthenticatedRequest } from "./auth.types.js";

@Injectable()
export class CadeModulesGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (request.auth?.area !== "CADE") {
      throw new ForbiddenException("Los módulos operativos de PSDEL estarán disponibles cuando se defina su contexto funcional.");
    }
    return true;
  }
}
