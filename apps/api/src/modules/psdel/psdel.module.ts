import { Module } from "@nestjs/common";
import { PsdelController } from "./psdel.controller.js";
import { PsdelService } from "./psdel.service.js";

@Module({ controllers: [PsdelController], providers: [PsdelService] })
export class PsdelModule {}
