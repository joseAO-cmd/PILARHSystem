import { CadeDatabaseModule } from "../../../infrastructure/database/prisma.module.js";
import { Module } from "@nestjs/common";
import { AnalysisController } from "./analysis.controller.js";
import { AnalysisService } from "./analysis.service.js";
import { IndicatorsModule } from "../indicators/indicators.module.js";

@Module({ imports: [CadeDatabaseModule, IndicatorsModule], controllers: [AnalysisController], providers: [AnalysisService] })
export class AnalysisModule {}
