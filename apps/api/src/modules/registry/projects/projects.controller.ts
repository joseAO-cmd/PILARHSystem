import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentUser, GeneralAdminAccess, Roles } from "../../auth/auth.decorators.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { UserRole } from "../../../generated/prisma/client.js";
import { ProjectWriteDto, RegistryListQueryDto } from "../registry.dto.js";
import { ProjectsService } from "./projects.service.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";

@Controller("projects")
@UseGuards(new CadeModulesGuard())
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @GeneralAdminAccess("CADE")
  @Get()
  list(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: RegistryListQueryDto) {
    return this.projects.list(principal, query);
  }

  @Get("options")
  options(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.projects.options(principal);
  }

  @Get(":id")
  get(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    return this.projects.get(principal, id);
  }

  @Post()
  create(@CurrentUser() principal: AuthenticatedPrincipal, @Body() body: ProjectWriteDto) {
    return this.projects.create(principal, body);
  }

  @Patch(":id")
  @Roles(UserRole.administrador)
  update(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: ProjectWriteDto) {
    return this.projects.update(principal, id, body);
  }

  @Post(":id/close")
  @Roles(UserRole.administrador)
  close(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    return this.projects.close(principal, id);
  }
}
