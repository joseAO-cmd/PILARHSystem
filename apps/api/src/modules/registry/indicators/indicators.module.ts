import { CadeDatabaseModule } from "../../../infrastructure/database/prisma.module.js";
import { Module } from "@nestjs/common";
import { RegistryCommonModule } from "../common/registry-common.module.js";
import { IndicatorsController } from "./indicators.controller.js";
import { IndicatorsService } from "./indicators.service.js";
import { IndicatorMeasurementQueries } from "./indicator-measurement.queries.js";

@Module({ imports: [CadeDatabaseModule, RegistryCommonModule], controllers: [IndicatorsController], providers: [IndicatorsService, IndicatorMeasurementQueries], exports: [IndicatorsService] })
export class IndicatorsModule {}
