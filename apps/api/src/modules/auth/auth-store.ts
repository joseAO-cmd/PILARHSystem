import type { AuthenticatedPrincipal } from "./auth.types.js";

type Area = AuthenticatedPrincipal["area"];
export type AuthUser = Omit<AuthenticatedPrincipal, "generalAnalysis"> & { passwordHash: string; isActive: boolean; resetVersion: number };
export type ResetToken = { id: string; userId: string; tokenHash: string; generation: number; expiresAt: Date; usedAt: Date | null; user: AuthUser };
export type StoredSession = { createdAt: Date; lastSeenAt: Date; expiresAt: Date; revokedAt: Date | null; credentialVersion: number; user: AuthUser };

export abstract class AuthStore {
  abstract areas(): Area[];
  abstract findByEmail(area: Area, email: string): Promise<AuthUser | null>;
  abstract findUser(area: Area, id: string): Promise<AuthUser | null>;
  abstract findSession(area: Area, id: string): Promise<StoredSession | null>;
  abstract deleteSession(area: Area, id: string): Promise<void>;
  abstract touchSession(area: Area, id: string, now: Date): Promise<boolean>;
  abstract createSession(user: AuthUser, id: string, expiresAt: Date, now: Date): Promise<void>;
  abstract logout(area: Area, userId: string, id: string): Promise<void>;
  abstract recordSecurityEvent(area: Area, userId: string, event: string): Promise<void>;
  abstract updateProfile(user: AuthUser, displayName: string): Promise<AuthUser | null>;
  abstract changePassword(user: AuthUser, hash: string, version: number, id: string, expiresAt: Date, now: Date, temporary: boolean): Promise<AuthUser>;
  abstract requestReset(user: AuthUser, hash: string, expiresAt: Date): Promise<number>;
  abstract findReset(area: Area, hash: string): Promise<ResetToken | null>;
  abstract deleteReset(area: Area, hash: string): Promise<void>;
  abstract completeReset(reset: ResetToken, hash: string, now: Date): Promise<void>;
}

export abstract class AuthPasswordHasher {
  abstract hash(password: string): Promise<string>;
  abstract verify(hash: string, password: string): Promise<boolean>;
}

export abstract class RecoveryMailer {
  abstract isAvailableFor(mailbox: Area | "GENERAL"): boolean;
  abstract sendPasswordReset(mailbox: Area | "GENERAL", token: string): Promise<void>;
}

export abstract class AuthSettings {
  abstract readonly generalAdminEmail: string;
  abstract readonly sessionIdleMs: number;
  abstract readonly sessionLifetimeMs: number;
}
