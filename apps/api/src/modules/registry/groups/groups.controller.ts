import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFiles, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileFieldsInterceptor } from "@nestjs/platform-express";
import { MAX_SPREADSHEET_BYTES, type SpreadsheetUpload } from "../../../infrastructure/files/spreadsheet-column.js";
import { CurrentUser, GeneralAdminAccess, Roles } from "../../auth/auth.decorators.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { RegistryRecordStatus, UserRole } from "../../../generated/prisma/client.js";
import { GroupMembershipWriteDto, GroupOpinionWriteDto, GroupStateDto, GroupWriteDto, RegistryListQueryDto } from "../registry.dto.js";
import { GroupsService } from "./groups.service.js";

@Controller("groups")
@UseGuards(new CadeModulesGuard())
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  @GeneralAdminAccess("CADE")
  @Get("opinions")
  opinions(@CurrentUser() user: AuthenticatedPrincipal) { return this.groups.listOpinions(user); }

  @Post("opinions")
  @Roles(UserRole.administrador)
  createOpinion(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: GroupOpinionWriteDto) { return this.groups.createOpinion(user, body); }

  @Patch("opinions/:id")
  @Roles(UserRole.administrador)
  updateOpinion(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: GroupOpinionWriteDto) {
    return this.groups.updateOpinion(user, id, body);
  }

  @Delete("opinions/:id")
  @Roles(UserRole.administrador)
  removeOpinion(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    return this.groups.removeOpinion(user, id);
  }

  @GeneralAdminAccess("CADE")
  @Get()
  list(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: RegistryListQueryDto) { return this.groups.list(user, query); }

  @Get(":id")
  get(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.groups.get(user, id); }

  @Get("import/options")
  importOptions(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.groups.importOptions(user);
  }

  @Post(":id/members/import")
  @UseInterceptors(FileFieldsInterceptor([{ name: "names", maxCount: 1 }, { name: "documents", maxCount: 1 }], {
    limits: { fileSize: MAX_SPREADSHEET_BYTES, files: 2, fields: 0 },
  }))
  importPeople(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param("id", ParseUUIDPipe) id: string,
    @UploadedFiles() files?: { names?: SpreadsheetUpload[]; documents?: SpreadsheetUpload[] },
  ) {
    return this.groups.importPeople(user, id, files?.names?.[0], files?.documents?.[0]);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: GroupWriteDto) { return this.groups.create(user, body); }

  @Patch(":id")
  update(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: GroupWriteDto) { return this.groups.update(user, id, body); }

  @Patch(":id/status")
  setStatus(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: GroupStateDto) { return this.groups.setStatus(user, id, body.status as RegistryRecordStatus); }

  @Get(":id/members")
  members(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.groups.listMembers(user, id); }

  @Post(":id/members")
  addMember(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: GroupMembershipWriteDto) { return this.groups.addMember(user, id, body); }

  @Post(":id/members/:memberId/deactivate")
  removeMember(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Param("memberId", ParseUUIDPipe) memberId: string) { return this.groups.removeMember(user, id, memberId); }
}
