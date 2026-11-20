import { Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentUser, GeneralAdminAccess, Roles } from "../../auth/auth.decorators.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { UserRole } from "../../../generated/prisma/client.js";
import { CatalogListQueryDto, CatalogWriteDto } from "../registry.dto.js";
import { CatalogsService } from "./catalogs.service.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";

@Controller("catalogs")
@UseGuards(new CadeModulesGuard())
export class CatalogsController {
  constructor(private readonly catalogs: CatalogsService) {}

  @GeneralAdminAccess("CADE")
  @Get()
  list(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: CatalogListQueryDto) {
    if (principal.generalAnalysis && query.type !== "activity_type" && query.type !== "sex") {
      throw new ForbiddenException("Este catálogo no está disponible en los filtros de análisis.");
    }
    return this.catalogs.list(principal, query);
  }

  @Post()
  @Roles(UserRole.administrador)
  create(@CurrentUser() principal: AuthenticatedPrincipal, @Body() body: CatalogWriteDto) {
    return this.catalogs.create(principal, body);
  }

  @Patch(":id")
  @Roles(UserRole.administrador)
  update(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: CatalogWriteDto) {
    return this.catalogs.update(principal, id, body);
  }

  @Post(":id/deactivate")
  @Roles(UserRole.administrador)
  deactivate(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    return this.catalogs.setActive(principal, id, false);
  }

  @Post(":id/activate")
  @Roles(UserRole.administrador)
  activate(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    return this.catalogs.setActive(principal, id, true);
  }
}
