import { CadeDatabaseModule } from "../../../infrastructure/database/prisma.module.js";
import { Module } from "@nestjs/common";
import { RegistryCommonModule } from "../common/registry-common.module.js";
import { ProjectsController } from "./projects.controller.js";
import { ProjectsService } from "./projects.service.js";

@Module({ imports: [CadeDatabaseModule, RegistryCommonModule], controllers: [ProjectsController], providers: [ProjectsService] })
export class ProjectsModule {}
