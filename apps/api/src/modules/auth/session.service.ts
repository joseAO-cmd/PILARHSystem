import { Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { AuthSettings, AuthStore } from "./auth-store.js";
import type { AuthenticatedPrincipal } from "./auth.types.js";

type Area = AuthenticatedPrincipal["area"];
export const tokenDigest = (value: string) => createHash("sha256").update(value).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
export const newSessionToken = (area: Area) => `${area === "CADE" ? "c" : "p"}.${newToken()}`;

export function sessionTokenArea(token: string): Area | undefined {
  return token.startsWith("c.") ? "CADE" : token.startsWith("p.") ? "PSDEL" : undefined;
}

export const isSessionToken = (token: string): boolean => /^(?:[cp]\.)?[A-Za-z0-9_-]{43}$/.test(token);

@Injectable()
export class SessionService {
  constructor(private readonly store: AuthStore, private readonly settings: AuthSettings) {}

  async resolve(token?: string) {
    const unauthorized = () => new UnauthorizedException("La sesión no es válida o venció.");
    if (!token || !isSessionToken(token)) throw unauthorized();
    const id = tokenDigest(token);
    const area = sessionTokenArea(token);
    const areas = this.store.areas().filter(candidate => !area || candidate === area);
    const lookups = await Promise.allSettled(areas.map(candidate => this.store.findSession(candidate, id)));
    const session = lookups.flatMap(result => result.status === "fulfilled" && result.value ? [result.value] : [])[0];
    if (!session) {
      if (lookups.some(result => result.status === "rejected")) throw new ServiceUnavailableException("No se pudo comprobar la sesión.");
      throw unauthorized();
    }

    const now = new Date();
    const { sessionIdleMs } = this.settings;
    const user = session.user;
    if (session.revokedAt || session.expiresAt <= now || now.getTime() - session.lastSeenAt.getTime() > sessionIdleMs ||
        !user.isActive || session.credentialVersion !== user.credentialVersion) {
      await this.store.deleteSession(user.area, id);
      throw unauthorized();
    }

    const { id: userId, area: userArea, role, email, displayName, psdelModule, credentialVersion, mustChangePassword } = user;
    const principal: AuthenticatedPrincipal = { id: userId, area: userArea, role, email, displayName, psdelModule, credentialVersion, mustChangePassword };
    return { principal, session: { id, createdAt: session.createdAt, expiresAt: session.expiresAt }, lastSeenAt: session.lastSeenAt, now };
  }

  async touch(area: Area, id: string, lastSeenAt: Date, now: Date): Promise<void> {
    if (now.getTime() - lastSeenAt.getTime() <= 60_000) return;
    if (!await this.store.touchSession(area, id, now)) throw new UnauthorizedException("La sesión no es válida o venció.");
  }
}
