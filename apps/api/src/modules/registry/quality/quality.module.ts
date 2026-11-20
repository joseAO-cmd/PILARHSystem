import { CadeDatabaseModule } from "../../../infrastructure/database/prisma.module.js";
import { Module } from "@nestjs/common";
import { QualityController } from "./quality.controller.js";
import { QualityService } from "./quality.service.js";

@Module({ imports: [CadeDatabaseModule], controllers: [QualityController], providers: [QualityService] })
export class QualityModule {}
