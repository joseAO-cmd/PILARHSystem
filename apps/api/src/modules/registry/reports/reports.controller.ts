import { Controller, Get, Query, StreamableFile, UseGuards } from "@nestjs/common";
import { CurrentUser, GeneralAdminAccess } from "../../auth/auth.decorators.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";
import { ReportActivitiesQueryDto, ReportQueryDto } from "../registry.dto.js";
import { ReportsService } from "./reports.service.js";

@Controller("reports")
@UseGuards(new CadeModulesGuard())
export class ReportsController {
  constructor(private readonly service: ReportsService) {}
  @GeneralAdminAccess("CADE")
  @Get("filter-options")
  filterOptions(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.service.filterOptions(principal);
  }

  @GeneralAdminAccess("CADE")
  @Get("activities")
  activities(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: ReportActivitiesQueryDto) {
    return this.service.listActivities(principal, query);
  }
  @GeneralAdminAccess("CADE")
  @Get("monthly")
  monthly(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: ReportActivitiesQueryDto) {
    return this.service.monthlyDetails(principal, query);
  }

  @GeneralAdminAccess("CADE")
  @Get("export.csv")
  async export(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: ReportQueryDto) {
    const csv = await this.service.exportCsv(principal, query);
    return new StreamableFile(Buffer.from(csv, "utf8"), {
      type: "text/csv; charset=utf-8",
      disposition: 'attachment; filename="reporte-monitoreo.csv"',
    });
  }
}
