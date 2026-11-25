import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentUser, Roles } from "../../auth/auth.decorators.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { UserRole } from "../../../generated/prisma/client.js";
import { ManualRosterMembershipWriteDto, RosterPeopleQueryDto } from "../registry.dto.js";
import { RosterService } from "./roster.service.js";

@Controller("roster")
@UseGuards(new CadeModulesGuard())
export class RosterController {
  constructor(private readonly roster: RosterService) {}

  @Get("groups")
  groups(@CurrentUser() user: AuthenticatedPrincipal) { return this.roster.listGroups(user); }

  @Get("people")
  people(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: RosterPeopleQueryDto) { return this.roster.searchPeople(user, query); }

  @Get("groups/:groupId/memberships")
  memberships(@CurrentUser() user: AuthenticatedPrincipal, @Param("groupId", ParseUUIDPipe) groupId: string) { return this.roster.listMemberships(user, groupId); }

  @Get("groups/:groupId/participants")
  participants(@CurrentUser() user: AuthenticatedPrincipal, @Param("groupId", ParseUUIDPipe) groupId: string) { return this.roster.listParticipants(user, groupId); }

  @Post("groups/:groupId/manual-memberships")
  @Roles(UserRole.administrador)
  addManualMembership(@CurrentUser() user: AuthenticatedPrincipal, @Param("groupId", ParseUUIDPipe) groupId: string, @Body() body: ManualRosterMembershipWriteDto) { return this.roster.addManualMembership(user, groupId, body); }

  @Patch("groups/:groupId/manual-memberships/:membershipId/status")
  @Roles(UserRole.administrador)
  deactivateManualMembership(@CurrentUser() user: AuthenticatedPrincipal, @Param("groupId", ParseUUIDPipe) groupId: string, @Param("membershipId", ParseUUIDPipe) membershipId: string) { return this.roster.deactivateManualMembership(user, groupId, membershipId); }

}
