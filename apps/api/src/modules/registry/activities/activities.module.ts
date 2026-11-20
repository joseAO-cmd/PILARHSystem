import { CadeDatabaseModule } from "../../../infrastructure/database/prisma.module.js";
import { Module } from "@nestjs/common";
import { RegistryCommonModule } from "../common/registry-common.module.js";
import { ActivitiesController } from "./activities.controller.js";
import { ActivitiesService } from "./activities.service.js";
import { ActivityParticipationsService } from "./activity-participations.service.js";

@Module({ imports: [CadeDatabaseModule, RegistryCommonModule], controllers: [ActivitiesController], providers: [ActivitiesService, ActivityParticipationsService] })
export class ActivitiesModule {}
