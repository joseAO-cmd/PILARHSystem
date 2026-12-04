import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { CurrentUser } from "../../auth/auth.decorators.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { ActivityWriteDto, ParticipationRosterBatchDto, ParticipationUpdateDto, ParticipationWriteDto, ProjectWriteDto, RegistryListQueryDto } from "../../registry/registry.dto.js";
import { ExtraProjectsService } from "./extra-projects.service.js";
import { ExtraActivitiesService } from "./extra-activities.service.js";

@Controller("psdel/extras")
export class ExtrasController {
  constructor(private readonly projects: ExtraProjectsService, private readonly activities: ExtraActivitiesService) {}

  @Get("projects")
  listProjects(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: RegistryListQueryDto) { return this.projects.list(user, query); }

  @Get("projects/options")
  projectOptions(@CurrentUser() user: AuthenticatedPrincipal) { return this.projects.options(user); }

  @Get("projects/:id")
  project(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.projects.get(user, id); }

  @Post("projects")
  createProject(@CurrentUser() user: AuthenticatedPrincipal, @Body() input: ProjectWriteDto) { return this.projects.save(user, input); }

  @Patch("projects/:id")
  updateProject(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() input: ProjectWriteDto) { return this.projects.save(user, input, id); }

  @Post("projects/:id/close")
  closeProject(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.projects.close(user, id); }

  @Get("activities")
  listActivities(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: RegistryListQueryDto) { return this.activities.list(user, query); }

  @Get("activities/filter-options")
  activityFilters(@CurrentUser() user: AuthenticatedPrincipal) { return this.activities.filterOptions(user); }

  @Get("activities/options")
  activityOptions(@CurrentUser() user: AuthenticatedPrincipal) { return this.activities.options(user); }

  @Get("activities/:id")
  activity(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.activities.get(user, id); }

  @Post("activities")
  createActivity(@CurrentUser() user: AuthenticatedPrincipal, @Body() input: ActivityWriteDto) { return this.activities.save(user, input); }

  @Patch("activities/:id")
  updateActivity(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() input: ActivityWriteDto) { return this.activities.save(user, input, id); }

  @Post("activities/:id/publish")
  publish(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.activities.publish(user, id); }

  @Delete("activities/:id")
  @HttpCode(204)
  remove(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.activities.remove(user, id); }

  @Get("activities/:id/participations")
  participations(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.activities.participations(user, id); }

  @Post("activities/:id/participations")
  addOne(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() input: ParticipationWriteDto) {
    return this.activities.addOne(user, id, input);
  }

  @Post("activities/:id/participations/roster")
  addRoster(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() input: ParticipationRosterBatchDto) {
    return this.activities.addRoster(user, id, input.participants);
  }

  @Patch("activities/:id/participations/:participationId")
  changeParticipation(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string,
    @Param("participationId", ParseUUIDPipe) participationId: string, @Body() input: ParticipationUpdateDto) {
    return this.activities.changeParticipation(user, id, participationId, input);
  }

  @Post("activities/:id/participations/:participationId/cancel")
  cancelParticipation(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string,
    @Param("participationId", ParseUUIDPipe) participationId: string) { return this.activities.changeParticipation(user, id, participationId); }

  @Get("catalogs")
  catalogs(@CurrentUser() user: AuthenticatedPrincipal, @Query("type") type: string) { return this.activities.catalogs(user, type); }

  @Get("indicators")
  indicators(@CurrentUser() user: AuthenticatedPrincipal) { return this.activities.indicators(user); }

  @Get("admin/accounts/assignable")
  assignable(@CurrentUser() user: AuthenticatedPrincipal) { return this.activities.assignable(user); }

  @Get("people")
  people(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: RegistryListQueryDto) { return this.activities.people(user, query.search, query.page); }

  @Get("people/:id")
  person(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.activities.person(user, id); }

  @Get("people/:id/activities")
  personActivities(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.activities.personActivities(user, id); }

  @Get("roster/groups")
  organizations(@CurrentUser() user: AuthenticatedPrincipal) { return this.activities.organizations(user); }

  @Get("roster/groups/:id/participants")
  roster(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.activities.roster(user, id); }
}
