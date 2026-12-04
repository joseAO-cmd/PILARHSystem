import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile, UseGuards } from "@nestjs/common";
import { CurrentUser } from "../../auth/auth.decorators.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { PersonStatus } from "../../../generated/prisma/client.js";
import { PeopleListQueryDto, PersonStateDto, PersonWriteDto } from "../registry.dto.js";
import { PeopleService } from "./people.service.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";

@Controller("people")
@UseGuards(new CadeModulesGuard())
export class PeopleController {
  constructor(private readonly people: PeopleService) {}

  @Get()
  list(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: PeopleListQueryDto) {
    return this.people.list(principal, query);
  }

  @Get("export.csv")
  async export(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: PeopleListQueryDto) {
    const csv = await this.people.exportCsv(principal, query);
    return new StreamableFile(Buffer.from(csv, "utf8"), {
      type: "text/csv; charset=utf-8",
      disposition: 'attachment; filename="personas-cade.csv"',
    });
  }

  @Get("organizations")
  organizations(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.people.organizations(principal);
  }

  @Get(":id")
  get(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    return this.people.get(principal, id);
  }

  @Post()
  create(@CurrentUser() principal: AuthenticatedPrincipal, @Body() body: PersonWriteDto) {
    return this.people.create(principal, body);
  }

  @Patch(":id")
  update(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: PersonWriteDto) {
    return this.people.update(principal, id, body);
  }

  @Post(":id/status")
  setStatus(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: PersonStateDto) {
    return this.people.setStatus(principal, id, body.status as PersonStatus);
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    return this.people.remove(principal, id);
  }
}
