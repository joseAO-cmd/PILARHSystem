import { PrismaMonitoringStore } from "../../infrastructure/database/prisma-monitoring.store.js";
import { Module } from "@nestjs/common";
import { PsdelDatabaseModule } from "../../infrastructure/database/prisma.module.js";
import { MonitoringController } from "./monitoring/monitoring.controller.js";
import { MonitoringStore } from "./monitoring/monitoring-store.js";
import { MonitoringService } from "./monitoring/monitoring.service.js";
import { ExtrasController } from "./extras/extras.controller.js";
import { ExtraProjectsService } from "./extras/extra-projects.service.js";
import { ExtraActivitiesService } from "./extras/extra-activities.service.js";

@Module({
  imports: [PsdelDatabaseModule],
  controllers: [MonitoringController, ExtrasController],
  providers: [MonitoringService, ExtraProjectsService, ExtraActivitiesService, { provide: MonitoringStore, useClass: PrismaMonitoringStore }],
})
export class PsdelModule {}
