import { createParamDecorator, ExecutionContext, SetMetadata } from "@nestjs/common";
import type { AuthenticatedPrincipal, AuthenticatedRequest } from "./auth.types.js";

export const IS_PUBLIC_KEY = "dcm.isPublic";
export const ALLOW_PENDING_PASSWORD_KEY = "dcm.allowPendingPasswordChange";
export const REQUIRED_ROLES_KEY = "dcm.requiredRoles";
export const GENERAL_ADMIN_ACCESS_KEY = "dcm.generalAdminAccess";

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const AllowPendingPasswordChange = () => SetMetadata(ALLOW_PENDING_PASSWORD_KEY, true);
export const Roles = (...roles: AuthenticatedPrincipal["role"][]) => SetMetadata(REQUIRED_ROLES_KEY, roles);
export const GeneralAdminAccess = (scope: AuthenticatedPrincipal["area"] | "session") => SetMetadata(GENERAL_ADMIN_ACCESS_KEY, scope);

export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext): AuthenticatedPrincipal =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().auth!,
);
