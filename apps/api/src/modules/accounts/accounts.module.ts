import { Module } from "@nestjs/common";
import { PasswordHasherService } from "../auth/password-hasher.service.js";
import { RecordAccessPolicy } from "../auth/record-access.policy.js";
import { AccountsController } from "./accounts.controller.js";
import { AccountsService } from "./accounts.service.js";

@Module({
  controllers: [AccountsController],
  providers: [AccountsService, PasswordHasherService, RecordAccessPolicy],
})
export class AccountsModule {}
