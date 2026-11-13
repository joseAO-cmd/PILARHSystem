import { Module } from "@nestjs/common";
import { RecordAccessPolicy } from "../../auth/record-access.policy.js";
import { AuditLogService } from "./audit-log.service.js";

@Module({ providers: [RecordAccessPolicy, AuditLogService], exports: [RecordAccessPolicy, AuditLogService] })
export class RegistryCommonModule {}
