import { Module } from "@nestjs/common";
import { RegistryCommonModule } from "../common/registry-common.module.js";
import { RosterController } from "./roster.controller.js";
import { RosterService } from "./roster.service.js";

@Module({ imports: [RegistryCommonModule], controllers: [RosterController], providers: [RosterService] })
export class RosterModule {}
