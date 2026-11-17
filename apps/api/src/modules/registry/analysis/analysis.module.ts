import { Module } from "@nestjs/common";
import { AnalysisController } from "./analysis.controller.js";
import { AnalysisService } from "./analysis.service.js";
import { IndicatorsModule } from "../indicators/indicators.module.js";

@Module({ imports: [IndicatorsModule], controllers: [AnalysisController], providers: [AnalysisService] })
export class AnalysisModule {}
