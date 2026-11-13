import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import type { AuthenticatedRequest } from "./auth.types.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (SAFE_METHODS.has(String(request.headers[":method"] ?? "").toUpperCase())) return true;
    const method = String((request as AuthenticatedRequest & { method?: string }).method ?? "").toUpperCase();
    if (SAFE_METHODS.has(method)) return true;

    const expectedOrigin = process.env.WEB_ORIGIN ?? "http://localhost:8100";
    const origin = request.headers.origin;
    const csrfHeader = request.headers["x-dcm-request"];
    const fetchSite = request.headers["sec-fetch-site"];
    const validHeader = csrfHeader === "1";
    const validOrigin = origin === expectedOrigin;
    const validFetchSite = fetchSite === undefined || fetchSite === "same-origin" || fetchSite === "same-site";

    if (!validHeader || !validOrigin || !validFetchSite) {
      throw new ForbiddenException("La solicitud no pudo validarse.");
    }
    return true;
  }
}
