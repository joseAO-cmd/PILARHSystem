import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentUser, GeneralAdminAccess, Roles } from "../../auth/auth.decorators.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { UserRole } from "../../../generated/prisma/client.js";
import { IndicatorListQueryDto, IndicatorStatusDto, IndicatorWriteDto } from "../registry.dto.js";
import { IndicatorsService } from "./indicators.service.js";

@Controller("indicators")
@UseGuards(new CadeModulesGuard())
export class IndicatorsController {
  constructor(private readonly indicators: IndicatorsService) {}

  @GeneralAdminAccess("CADE")
  @Get()
  list(@CurrentUser() user: AuthenticatedPrincipal, @Query() filters: IndicatorListQueryDto) { return this.indicators.list(user, filters, filters.includeInactive === "true"); }

  @Get(":id")
  @Roles(UserRole.administrador)
  get(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.indicators.get(user, id); }

  @Post()
  @Roles(UserRole.administrador)
  create(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: IndicatorWriteDto) { return this.indicators.create(user, body); }

  @Patch(":id")
  @Roles(UserRole.administrador)
  update(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: IndicatorWriteDto) { return this.indicators.update(user, id, body); }

  @Patch(":id/status")
  @Roles(UserRole.administrador)
  setActive(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: IndicatorStatusDto) { return this.indicators.setActive(user, id, body.isActive); }
}
