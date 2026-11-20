import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import type { AuthenticatedRequest } from "./auth.types.js";
import { permitsCsrfRequest } from "./route-access.policy.js";

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { method, headers } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = (name: string) => {
      const value = headers[name];
      return Array.isArray(value) ? value.join(",") : value;
    };
    if (!permitsCsrfRequest({ method, origin: header("origin"), header: header("x-dcm-request"), site: header("sec-fetch-site") },
      process.env.WEB_ORIGIN ?? "http://localhost:8100")) {
      throw new ForbiddenException("La solicitud no pudo validarse.");
    }
    return true;
  }
}
