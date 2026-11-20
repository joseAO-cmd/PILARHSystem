import { BadRequestException, ForbiddenException, Injectable, OnModuleInit, UnauthorizedException } from "@nestjs/common";
import { AuthPasswordHasher, AuthSettings, AuthStore, RecoveryMailer } from "./auth-store.js";
import { isSessionToken, newSessionToken, newToken, sessionTokenArea, tokenDigest } from "./session.service.js";
import { publicUser, type AuthenticatedPrincipal, type AuthenticatedSession } from "./auth.types.js";

type Area = AuthenticatedPrincipal["area"];
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const SAFE_CREDENTIAL_ERROR = "El correo o la contraseña no son correctos.";
const INVALID_RESET = "El enlace venció o ya fue utilizado. Solicita uno nuevo.";
const normalizeEmail = (value: string) => value.trim().normalize("NFC").toLowerCase();
const managesPassword = (role: AuthenticatedPrincipal["role"]) => role === "administrador" || role === "administrador_general";

@Injectable()
export class AuthService implements OnModuleInit {
  private dummyPasswordHash = "";

  constructor(
    private readonly store: AuthStore,
    private readonly hasher: AuthPasswordHasher,
    private readonly mailer: RecoveryMailer,
    private readonly settings: AuthSettings,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyPasswordHash = await this.hasher.hash(newToken());
  }

  private async findAccount(area: Area, email: string) {
    const generalEmail = normalizeEmail(this.settings.generalAdminEmail);
    if (area === "CADE") return this.store.findByEmail("CADE", email);
    if (email === generalEmail) {
      const general = await this.store.findByEmail("CADE", email);
      return general?.role === "administrador_general" ? general : null;
    }
    const regional = await this.store.findByEmail("PSDEL", email);
    if (regional) return regional;
    const general = await this.store.findByEmail("CADE", email).catch(() => null);
    return general?.role === "administrador_general" ? general : null;
  }

  async login(area: Area, emailValue: string, password: string, oldToken?: string) {
    const user = await this.findAccount(area, normalizeEmail(emailValue));
    const valid = await this.hasher.verify(user?.passwordHash ?? this.dummyPasswordHash, password);
    if (!user || !valid || !user.isActive) {
      if (user) await this.store.recordSecurityEvent(user.area, user.id, "login_failed");
      throw new UnauthorizedException(SAFE_CREDENTIAL_ERROR);
    }
    if (oldToken && isSessionToken(oldToken)) {
      const oldArea = sessionTokenArea(oldToken);
      const areas = this.store.areas().filter(candidate => !oldArea || candidate === oldArea);
      await Promise.allSettled(areas.map(candidate => this.store.deleteSession(candidate, tokenDigest(oldToken))));
    }
    const { token, now, expiresAt, maxAge } = this.issueSession(user.area);
    await this.store.createSession(user, tokenDigest(token), expiresAt, now);
    return { token, maxAge, user: publicUser(user) };
  }

  async logout(principal?: AuthenticatedPrincipal, session?: AuthenticatedSession): Promise<void> {
    if (principal && session) await this.store.logout(principal.area, principal.id, session.id);
  }

  getCurrentUser(principal: AuthenticatedPrincipal) { return publicUser(principal); }

  async updateProfile(principal: AuthenticatedPrincipal, displayName: string) {
    if (principal.role !== "administrador_general") throw new ForbiddenException();
    const user = await this.store.findUser(principal.area, principal.id);
    if (!user || user.credentialVersion !== principal.credentialVersion) throw new UnauthorizedException();
    const updated = await this.store.updateProfile(user, displayName);
    if (!updated) throw new UnauthorizedException();
    return publicUser(updated);
  }

  async changePassword(principal: AuthenticatedPrincipal, currentPassword: string, newPassword: string, temporary: boolean) {
    const user = await this.store.findUser(principal.area, principal.id);
    if (!user || !user.isActive || user.credentialVersion !== principal.credentialVersion) throw new UnauthorizedException("La sesión no es válida o venció.");
    if (temporary !== user.mustChangePassword || (!temporary && !managesPassword(user.role))) throw new ForbiddenException("No se puede completar este cambio desde el estado actual de la cuenta.");
    if (!await this.hasher.verify(user.passwordHash, currentPassword)) throw new UnauthorizedException("No se pudo validar la contraseña actual.");
    if (await this.hasher.verify(user.passwordHash, newPassword)) throw new BadRequestException("La contraseña nueva debe ser distinta de la actual.");

    const { token, now, expiresAt, maxAge } = this.issueSession(user.area);
    const updated = await this.store.changePassword(user, await this.hasher.hash(newPassword), principal.credentialVersion, tokenDigest(token), expiresAt, now, temporary);
    return { token, maxAge, user: publicUser(updated) };
  }

  async requestPasswordReset(area: Area, emailValue: string): Promise<void> {
    const user = await this.findAccount(area, normalizeEmail(emailValue));
    if (!user?.isActive || !managesPassword(user.role)) return;
    const mailbox = user.role === "administrador_general" ? "GENERAL" : user.area;
    if (!this.mailer.isAvailableFor(mailbox)) return;
    const token = newToken();
    const hash = tokenDigest(token);
    await this.store.requestReset(user, hash, new Date(Date.now() + RESET_TOKEN_TTL_MS));
    void this.mailer.sendPasswordReset(mailbox, token).catch(() => this.store.deleteReset(user.area, hash).catch(() => undefined));
  }

  async completePasswordReset(token: string, newPassword: string): Promise<void> {
    const now = new Date();
    const hash = tokenDigest(token);
    const results = await Promise.allSettled(this.store.areas().map(area => this.store.findReset(area, hash)));
    const reset = results.flatMap(result => result.status === "fulfilled" && result.value ? [result.value] : [])[0];
    if (!reset || reset.usedAt || reset.expiresAt <= now || !reset.user.isActive || !managesPassword(reset.user.role) || reset.generation !== reset.user.resetVersion) {
      throw new BadRequestException(INVALID_RESET);
    }
    if (await this.hasher.verify(reset.user.passwordHash, newPassword)) throw new BadRequestException("La contraseña nueva debe ser distinta de la actual.");
    await this.store.completeReset(reset, await this.hasher.hash(newPassword), now);
  }

  private issueSession(area: Area) {
    const token = newSessionToken(area);
    const now = new Date();
    const maxAge = this.settings.sessionLifetimeMs;
    return { token, now, expiresAt: new Date(now.getTime() + maxAge), maxAge };
  }
}
