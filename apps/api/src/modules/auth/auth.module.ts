import { CadeDatabaseModule, PsdelDatabaseModule } from "../../infrastructure/database/prisma.module.js";
import { Module } from "@nestjs/common";
import { loadApiEnvironment } from "../../config/environment.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { SessionService } from "./session.service.js";
import { AuthPasswordHasher, AuthSettings, AuthStore, RecoveryMailer } from "./auth-store.js";
import { PrismaAuthStore } from "../../infrastructure/database/prisma-auth.store.js";
import { PasswordHasherService } from "../../infrastructure/security/password-hasher.service.js";
import { PasswordResetMailerService } from "../../infrastructure/mail/password-reset-mailer.service.js";
import { RecordAccessPolicy } from "./record-access.policy.js";

@Module({ imports: [CadeDatabaseModule, PsdelDatabaseModule],
  controllers: [AuthController],
  providers: [
    AuthService, SessionService, RecordAccessPolicy,
    { provide: AuthStore, useClass: PrismaAuthStore },
    {
      provide: AuthSettings,
      useFactory: (): AuthSettings => {
        const environment = loadApiEnvironment();
        return {
          generalAdminEmail: process.env.INITIAL_GENERAL_ADMIN ?? "",
          sessionIdleMs: environment.sessionIdleMinutes * 60_000,
          sessionLifetimeMs: environment.sessionAbsoluteHours * 3_600_000,
        };
      },
    },
    { provide: AuthPasswordHasher, useClass: PasswordHasherService },
    { provide: RecoveryMailer, useClass: PasswordResetMailerService },
  ],
  exports: [AuthService, SessionService, RecordAccessPolicy],
})
export class AuthModule {}
