import { CadeDatabaseModule } from "../../../infrastructure/database/prisma.module.js";
import { Module } from "@nestjs/common";
import { ReportsController } from "./reports.controller.js";
import { ReportsService } from "./reports.service.js";

@Module({ imports: [CadeDatabaseModule], controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
