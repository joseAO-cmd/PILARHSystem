import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentUser, Roles } from "../../auth/auth.decorators.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { UserRole } from "../../../generated/prisma/client.js";
import { AnalysisFilterDto, IndicatorStatusDto, IndicatorWriteDto } from "../registry.dto.js";
import { IndicatorsService } from "./indicators.service.js";

@Controller("indicators")
@UseGuards(new CadeModulesGuard())
export class IndicatorsController {
  constructor(private readonly indicators: IndicatorsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedPrincipal, @Query() filters: AnalysisFilterDto, @Query("includeInactive") includeInactive?: string) { return this.indicators.list(user, filters, includeInactive === "true"); }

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
