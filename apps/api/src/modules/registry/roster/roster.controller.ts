import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { CurrentUser, Roles } from "../../auth/auth.decorators.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { UserRole } from "../../../generated/prisma/client.js";
import { ManualRosterMembershipWriteDto, RosterImportConfirmDto, RosterPeopleQueryDto } from "../registry.dto.js";
import type { EvidenceUpload } from "../evidences/evidences.service.js";
import { MAX_ROSTER_SIZE, RosterService } from "./roster.service.js";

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

  @Post("groups/:groupId/manual-memberships")
  @Roles(UserRole.administrador)
  addManualMembership(@CurrentUser() user: AuthenticatedPrincipal, @Param("groupId", ParseUUIDPipe) groupId: string, @Body() body: ManualRosterMembershipWriteDto) { return this.roster.addManualMembership(user, groupId, body); }

  @Patch("groups/:groupId/manual-memberships/:membershipId/status")
  @Roles(UserRole.administrador)
  deactivateManualMembership(@CurrentUser() user: AuthenticatedPrincipal, @Param("groupId", ParseUUIDPipe) groupId: string, @Param("membershipId", ParseUUIDPipe) membershipId: string) { return this.roster.deactivateManualMembership(user, groupId, membershipId); }

  @Post("import/preview")
  @Roles(UserRole.administrador)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_ROSTER_SIZE, files: 1, fields: 0, parts: 1 } }))
  preview(@CurrentUser() user: AuthenticatedPrincipal, @UploadedFile() file: EvidenceUpload) { return this.roster.preview(user, file); }

  @Post("import/confirm")
  @Roles(UserRole.administrador)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_ROSTER_SIZE, files: 1, fields: 1, fieldSize: 1024, parts: 2 } }))
  confirm(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: RosterImportConfirmDto, @UploadedFile() file: EvidenceUpload) { return this.roster.confirm(user, file, body.contentHash); }

  @Get("import/history")
  @Roles(UserRole.administrador)
  history(@CurrentUser() user: AuthenticatedPrincipal) { return this.roster.history(user); }

  @Get("import/template")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", "attachment; filename=plantilla-padron.csv")
  @Header("Cache-Control", "no-store")
  template() { return "record_id,first_names,last_names,national_id,profile_type,organization_type,adjusted_department,department,technician,municipality,village,hamlet,representative,representative_national_id,representative_phone,opinion_name,member_name,captured_name,reported_age,reported_age_group,social_group,beneficiary_category\r\n"; }
}
