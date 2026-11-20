import { PrismaMonitoringStore } from "../../infrastructure/database/prisma-monitoring.store.js";
import { Module } from "@nestjs/common";
import { PsdelDatabaseModule } from "../../infrastructure/database/prisma.module.js";
import { MonitoringController } from "./monitoring/monitoring.controller.js";
import { MonitoringStore } from "./monitoring/monitoring-store.js";
import { MonitoringService } from "./monitoring/monitoring.service.js";

@Module({ imports: [PsdelDatabaseModule], controllers: [MonitoringController], providers: [MonitoringService, { provide: MonitoringStore, useClass: PrismaMonitoringStore }] })
export class PsdelModule {}
