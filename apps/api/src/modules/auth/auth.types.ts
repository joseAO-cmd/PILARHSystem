import type { ProgramArea, UserRole } from "../../generated/prisma/client.js";

export type AuthenticatedPrincipal = {
  id: string;
  email: string;
  role: UserRole;
  area: ProgramArea;
  mustChangePassword: boolean;
  credentialVersion: number;
};

export type AuthenticatedSession = {
  id: string;
  createdAt: Date;
  expiresAt: Date;
};

export type AuthenticatedRequest = {
  headers: Record<string, string | string[] | undefined>;
  ip: string;
  auth?: AuthenticatedPrincipal;
  authSession?: AuthenticatedSession;
};

export type PublicUser = Pick<AuthenticatedPrincipal, "id" | "email" | "role" | "area" | "mustChangePassword">;

export function publicUser(user: AuthenticatedPrincipal): PublicUser {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    area: user.area,
    mustChangePassword: user.mustChangePassword,
  };
}
