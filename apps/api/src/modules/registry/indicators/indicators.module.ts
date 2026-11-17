import { Module } from "@nestjs/common";
import { RegistryCommonModule } from "../common/registry-common.module.js";
import { IndicatorsController } from "./indicators.controller.js";
import { IndicatorsService } from "./indicators.service.js";

@Module({ imports: [RegistryCommonModule], controllers: [IndicatorsController], providers: [IndicatorsService], exports: [IndicatorsService] })
export class IndicatorsModule {}
