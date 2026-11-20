import { CadeDatabaseModule } from "../../../infrastructure/database/prisma.module.js";
import { Module } from "@nestjs/common";
import { RegistryCommonModule } from "../common/registry-common.module.js";
import { GroupsController } from "./groups.controller.js";
import { GroupsService } from "./groups.service.js";

@Module({ imports: [CadeDatabaseModule, RegistryCommonModule], controllers: [GroupsController], providers: [GroupsService] })
export class GroupsModule {}
