import { Controller, Get, Header, Query, UseGuards } from "@nestjs/common";
import { CurrentUser } from "../../auth/auth.decorators.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";
import { ReportActivitiesQueryDto, ReportQueryDto } from "../registry.dto.js";
import { ReportsService } from "./reports.service.js";

@Controller("reports")
@UseGuards(new CadeModulesGuard())
export class ReportsController {
  constructor(private readonly service: ReportsService) {}
  @Get("activities")
  activities(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: ReportActivitiesQueryDto) {
    return this.service.listActivities(principal, query);
  }
  @Get("export.csv")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="reporte-monitoreo.csv"')
  export(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: ReportQueryDto) {
    return this.service.exportCsv(principal, query);
  }
}
