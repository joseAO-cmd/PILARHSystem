import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { CurrentUser } from "../../auth/auth.decorators.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";
import { AnalysisFilterDto } from "../registry.dto.js";
import { AnalysisService } from "./analysis.service.js";

@Controller("analysis")
@UseGuards(new CadeModulesGuard())
export class AnalysisController {
  constructor(private readonly service: AnalysisService) {}
  @Get("dashboard")
  dashboard(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: AnalysisFilterDto) {
    return this.service.dashboard(principal, query);
  }
}
