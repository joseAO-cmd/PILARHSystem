import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { CurrentUser, GeneralAdminAccess } from "../../auth/auth.decorators.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";
import { AnalysisFilterDto, GroupParticipationQueryDto, ObservationQueryDto } from "../registry.dto.js";
import { AnalysisService } from "./analysis.service.js";

@Controller("analysis")
@UseGuards(new CadeModulesGuard())
export class AnalysisController {
  constructor(private readonly service: AnalysisService) {}
  @GeneralAdminAccess("CADE")
  @Get("dashboard")
  dashboard(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: AnalysisFilterDto) {
    return this.service.dashboard(principal, query);
  }
  @GeneralAdminAccess("CADE")
  @Get("observations/activities")
  observationActivities(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.service.observationActivities(principal);
  }

  @GeneralAdminAccess("CADE")
  @Get("observations")
  observations(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: ObservationQueryDto) {
    return this.service.observations(principal, query);
  }
  @GeneralAdminAccess("CADE")
  @Get("group-participations")
  groupParticipations(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: GroupParticipationQueryDto) {
    return this.service.groupParticipations(principal, query);
  }
}
