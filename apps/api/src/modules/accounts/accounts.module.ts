import { CadeDatabaseModule, PsdelDatabaseModule } from "../../infrastructure/database/prisma.module.js";
import { Module } from "@nestjs/common";
import { PasswordHasherService } from "../../infrastructure/security/password-hasher.service.js";
import { RecordAccessPolicy } from "../auth/record-access.policy.js";
import { AccountsController } from "./accounts.controller.js";
import { AccountsService } from "./accounts.service.js";

@Module({ imports: [CadeDatabaseModule, PsdelDatabaseModule],
  controllers: [AccountsController],
  providers: [AccountsService, PasswordHasherService, RecordAccessPolicy],
})
export class AccountsModule {}
