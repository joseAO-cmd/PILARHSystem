import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { CurrentUser } from "../../auth/auth.decorators.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";
import { ConsultationQueryDto } from "../registry.dto.js";
import { ConsultationService } from "./consultation.service.js";

@Controller("consultation")
@UseGuards(new CadeModulesGuard())
export class ConsultationController {
  constructor(private readonly service: ConsultationService) {}
  @Get()
  list(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: ConsultationQueryDto) {
    return this.service.list(principal, query);
  }
}
