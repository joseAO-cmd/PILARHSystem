import { createParamDecorator, ExecutionContext, SetMetadata } from "@nestjs/common";
import type { AuthenticatedPrincipal, AuthenticatedRequest } from "./auth.types.js";
import type { UserRole } from "../../generated/prisma/client.js";

export const IS_PUBLIC_KEY = "dcm.isPublic";
export const ALLOW_PENDING_PASSWORD_KEY = "dcm.allowPendingPasswordChange";
export const REQUIRED_ROLES_KEY = "dcm.requiredRoles";

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const AllowPendingPasswordChange = () => SetMetadata(ALLOW_PENDING_PASSWORD_KEY, true);
export const Roles = (...roles: UserRole[]) => SetMetadata(REQUIRED_ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext): AuthenticatedPrincipal =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().auth!,
);
