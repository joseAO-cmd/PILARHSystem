import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { CurrentUser, GeneralAdminAccess } from "../../auth/auth.decorators.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { kinds, type Kind } from "./monitoring-definition.js";
import { MonitoringService } from "./monitoring.service.js";

function recordKind(input: string): Kind {
  if (!kinds.includes(input as Kind)) throw new BadRequestException("Tipo de registro no válido.");
  return input as Kind;
}

@Controller("psdel/monitoring")
export class MonitoringController {
  constructor(private readonly service: MonitoringService) {}

  @Get("workspace")
  workspace(@CurrentUser() user: AuthenticatedPrincipal, @Query("registration") registration?: string) {
    return this.service.workspace(user, registration === "rse-project");
  }

  @GeneralAdminAccess("PSDEL")
  @Get("analysis")
  analysis(@CurrentUser() user: AuthenticatedPrincipal, @Query("area") area?: string, @Query("project") project?: string, @Query("from") from?: string, @Query("to") to?: string) {
    return this.service.analysis(user, { area, project, from, to });
  }

  @Post("records/:kind")
  @HttpCode(200)
  save(@CurrentUser() user: AuthenticatedPrincipal, @Param("kind") kind: string, @Body() body: unknown) {
    return this.service.save(user, recordKind(kind), body);
  }

  @Patch("records/:kind/:id")
  update(@CurrentUser() user: AuthenticatedPrincipal, @Param("kind") kind: string, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.service.save(user, recordKind(kind), body, id);
  }

  @Delete("records/:kind/:id")
  @HttpCode(204)
  remove(@CurrentUser() user: AuthenticatedPrincipal, @Param("kind") kind: string, @Param("id", ParseUUIDPipe) id: string) {
    return this.service.remove(user, recordKind(kind), id);
  }
}
