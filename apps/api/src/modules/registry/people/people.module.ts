import { CadeDatabaseModule } from "../../../infrastructure/database/prisma.module.js";
import { Module } from "@nestjs/common";
import { RegistryCommonModule } from "../common/registry-common.module.js";
import { PeopleController } from "./people.controller.js";
import { PeopleService } from "./people.service.js";

@Module({ imports: [CadeDatabaseModule, RegistryCommonModule], controllers: [PeopleController], providers: [PeopleService] })
export class PeopleModule {}
