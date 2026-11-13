import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { AuthSessionGuard } from "./auth-session.guard.js";
import { CsrfGuard } from "./csrf.guard.js";
import { PasswordHasherService } from "./password-hasher.service.js";
import { PasswordResetMailerService } from "./password-reset-mailer.service.js";
import { RecordAccessPolicy } from "./record-access.policy.js";

@Module({
  controllers: [AuthController],
  providers: [AuthService, AuthSessionGuard, CsrfGuard, PasswordHasherService, PasswordResetMailerService, RecordAccessPolicy],
  exports: [AuthService, AuthSessionGuard, RecordAccessPolicy],
})
export class AuthModule {}
