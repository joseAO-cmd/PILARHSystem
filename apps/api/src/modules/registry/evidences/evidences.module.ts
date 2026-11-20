import { CadeDatabaseModule } from "../../../infrastructure/database/prisma.module.js";
import { Module } from "@nestjs/common";
import { RegistryCommonModule } from "../common/registry-common.module.js";
import { EvidencesController } from "./evidences.controller.js";
import { EvidencesService } from "./evidences.service.js";

@Module({ imports: [CadeDatabaseModule, RegistryCommonModule], controllers: [EvidencesController], providers: [EvidencesService] })
export class EvidencesModule {}
