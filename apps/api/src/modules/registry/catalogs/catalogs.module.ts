import { CadeDatabaseModule } from "../../../infrastructure/database/prisma.module.js";
import { Module } from "@nestjs/common";
import { RegistryCommonModule } from "../common/registry-common.module.js";
import { CatalogsController } from "./catalogs.controller.js";
import { CatalogsService } from "./catalogs.service.js";

@Module({ imports: [CadeDatabaseModule, RegistryCommonModule], controllers: [CatalogsController], providers: [CatalogsService] })
export class CatalogsModule {}
