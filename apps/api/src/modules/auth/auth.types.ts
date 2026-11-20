type ProgramArea = "CADE" | "PSDEL";
type UserRole = "administrador" | "administrador_general" | "user";
type PsdelModule = "education" | "gag" | "rse";

export type AuthenticatedPrincipal = {
  id: string;
  email: string;
  displayName?: string | null;
  role: UserRole;
  area: ProgramArea;
  mustChangePassword: boolean;
  credentialVersion: number;
  psdelModule?: PsdelModule | null;
  generalAnalysis?: true;
};

export type AuthenticatedSession = {
  id: string;
  createdAt: Date;
  expiresAt: Date;
};

export type AuthenticatedRequest = {
  headers: Record<string, string | string[] | undefined>;
  ip: string;
  method?: string;
  auth?: AuthenticatedPrincipal;
  authSession?: AuthenticatedSession;
};

export type PublicUser = Pick<AuthenticatedPrincipal, "id" | "email" | "displayName" | "role" | "area" | "mustChangePassword" | "psdelModule">;

export function publicUser(user: AuthenticatedPrincipal): PublicUser {
  return {
    id: user.id,
    psdelModule: user.psdelModule,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    area: user.area,
    mustChangePassword: user.mustChangePassword,
  };
}
