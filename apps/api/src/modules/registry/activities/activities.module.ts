import { Module } from "@nestjs/common";
import { RegistryCommonModule } from "../common/registry-common.module.js";
import { ActivitiesController } from "./activities.controller.js";
import { ActivitiesService } from "./activities.service.js";

@Module({ imports: [RegistryCommonModule], controllers: [ActivitiesController], providers: [ActivitiesService] })
export class ActivitiesModule {}
