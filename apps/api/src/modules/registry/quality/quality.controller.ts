import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { CurrentUser, GeneralAdminAccess } from "../../auth/auth.decorators.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { QualityListQueryDto } from "../registry.dto.js";
import { QualityService } from "./quality.service.js";

@Controller("quality")
@UseGuards(new CadeModulesGuard())
export class QualityController {
  constructor(private readonly quality: QualityService) {}
  @GeneralAdminAccess("CADE")
  @Get()
  list(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: QualityListQueryDto) { return this.quality.list(user, query); }
}
