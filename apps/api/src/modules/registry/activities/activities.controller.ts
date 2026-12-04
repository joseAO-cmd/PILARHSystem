import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentUser, GeneralAdminAccess } from "../../auth/auth.decorators.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { ActivityStatus, ParticipationStatus } from "../../../generated/prisma/client.js";
import { ActivityStateDto, ActivityWriteDto, ParticipationRosterBatchDto, ParticipationUpdateDto, ParticipationWriteDto, RegistryListQueryDto } from "../registry.dto.js";
import { ActivitiesService } from "./activities.service.js";
import { ActivityParticipationsService } from "./activity-participations.service.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";

@Controller("activities")
@UseGuards(new CadeModulesGuard())
export class ActivitiesController {
  constructor(
    private readonly activities: ActivitiesService,
    private readonly participations: ActivityParticipationsService,
  ) {}

  @Get()
  list(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: RegistryListQueryDto) {
    return this.activities.list(principal, query);
  }

  @Get("filter-options")
  filterOptions(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.activities.filterOptions(principal);
  }

  @GeneralAdminAccess("CADE")
  @Get(":id")
  get(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    return this.activities.get(principal, id);
  }

  @Post()
  create(@CurrentUser() principal: AuthenticatedPrincipal, @Body() body: ActivityWriteDto) {
    return this.activities.create(principal, body);
  }

  @Patch(":id")
  update(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: ActivityWriteDto) {
    return this.activities.update(principal, id, body);
  }

  @Patch(":id/status")
  setStatus(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: ActivityStateDto) {
    return this.activities.setStatus(principal, id, body.status as ActivityStatus);
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    return this.activities.remove(principal, id);
  }

  @GeneralAdminAccess("CADE")
  @Get(":id/participations")
  listParticipations(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    return this.participations.listParticipations(principal, id);
  }

  @Post(":id/participations")
  createParticipation(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: ParticipationWriteDto) {
    return this.participations.createParticipation(principal, id, body);
  }

  @Post(":id/participations/roster")
  createRosterParticipations(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: ParticipationRosterBatchDto) {
    return this.participations.createRosterParticipations(principal, id, body.participants);
  }

  @Patch(":id/participations/:participationId")
  updateParticipation(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("participationId", ParseUUIDPipe) participationId: string,
    @Body() body: ParticipationUpdateDto,
  ) {
    return this.participations.updateParticipation(principal, id, participationId, body);
  }

  @Post(":id/participations/:participationId/cancel")
  cancelParticipation(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("participationId", ParseUUIDPipe) participationId: string,
  ) {
    return this.participations.setParticipationStatus(principal, id, participationId, ParticipationStatus.cancelled);
  }
}
