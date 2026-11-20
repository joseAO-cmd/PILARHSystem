import { PsdelGroupsService } from "./psdel-groups.service.js";
import { PsdelAnalysisService } from "./psdel-analysis.service.js";
import { PsdelEvidenceService } from "./psdel-evidence.service.js";
import { PsdelExportService } from "./psdel-export.service.js";
import { RegisterPsdelParticipantDto } from "./psdel.dto.js";
import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Res, StreamableFile, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { CurrentUser, GeneralAdminAccess } from "../auth/auth.decorators.js";
import { UserRole } from "../../generated/prisma/client.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import { CreateAttendanceDto, CreateEducationParticipantDto, CreateEducationSessionDto, CreateGagDto, CreatePgagDto, CreatePgagMembershipDto, CreateQuarterReportDto, CreateRetiredGroupDto, ListPsdelQueryDto, PsdelEvidenceWriteDto } from "./psdel.dto.js";
import { PsdelService } from "./psdel.service.js";
import { MAX_EVIDENCE_SIZE, type EvidenceUpload } from "../../infrastructure/files/evidence-file.js";

@Controller("psdel")
export class PsdelController {
  constructor(
    private readonly service: PsdelService,
    private readonly groups: PsdelGroupsService,
    private readonly analysis: PsdelAnalysisService,
    private readonly evidenceService: PsdelEvidenceService,
    private readonly exports: PsdelExportService,
  ) {}

  @Get("gags") listGags(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: ListPsdelQueryDto) { return this.groups.listGags(user, query); }
  @Get("assignable-users") listAssignableUsers(@CurrentUser() user: AuthenticatedPrincipal) { return this.service.listAssignableUsers(user); }
  @Get("registration-options") registrationOptions(@CurrentUser() user: AuthenticatedPrincipal) { return this.service.registrationOptions(user); }
  @GeneralAdminAccess("PSDEL")
  @Get("quarter-summary") quarterSummary(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: ListPsdelQueryDto) { return this.analysis.quarterSummary(user, query); }
  @GeneralAdminAccess("PSDEL")
  @Get("summary") summary(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: ListPsdelQueryDto) { return this.analysis.summary(user, query); }
  @Post("gags") createGag(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: CreateGagDto) { return this.groups.createGag(user, body); }
  @Patch("gags/:id") updateGag(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: CreateGagDto) { return this.groups.updateGag(user, id, body); }
  @Post("pgags") createPgag(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: CreatePgagDto) { return this.groups.createPgag(user, body); }
  @Patch("pgags/:id") updatePgag(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: CreatePgagDto) { return this.groups.updatePgag(user, id, body); }
  @Post("pgags/:id/memberships") addPgagMembership(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: CreatePgagMembershipDto) { return this.groups.addPgagMembership(user, id, body); }
  @Post("retired-groups") createRetired(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: CreateRetiredGroupDto) { return this.groups.createRetired(user, body); }
  @Patch("retired-groups/:id") updateRetired(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: CreateRetiredGroupDto) { return this.groups.updateRetired(user, id, body); }
  @Get("gags/:id/reports") listReports(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Query() query: ListPsdelQueryDto) { return this.groups.listGagReports(user, id, query); }
  @Post("gags/:id/reports") createReport(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: CreateQuarterReportDto) { return this.groups.createGagReport(user, id, body); }
  @Get("pgags") listPgags(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: ListPsdelQueryDto) { return this.groups.listPgags(user, query); }
  @Get("retired-groups") listRetired(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: ListPsdelQueryDto) { return this.groups.listRetired(user, query); }
  @Post("registrations") register(@CurrentUser() user: AuthenticatedPrincipal, @Body() input: RegisterPsdelParticipantDto) { return this.service.registerParticipant(user, input); }
  @GeneralAdminAccess("PSDEL")
  @Get("sessions/:id") session(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.service.getSession(user, id); }
  @Post("sessions/:id/archive") archiveSession(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.service.archiveRecord(user, "session", id); }
  @Post("participants/:id/archive") archiveParticipant(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.service.archiveRecord(user, "participant", id); }
  @Get("participants/suggestions") suggestParticipants(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: ListPsdelQueryDto) { return this.service.suggestParticipants(user, query.search); }
  @Get("participants/:id") participant(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.service.getParticipant(user, id); }
  @Get("participants") listParticipants(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: ListPsdelQueryDto) { return this.service.listParticipants(user, query); }
  @Post("participants") createParticipant(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: CreateEducationParticipantDto) { return this.service.createParticipant(user, body); }
  @Patch("participants/:id") updateParticipant(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: CreateEducationParticipantDto) { return this.service.updateParticipant(user, id, body); }
  @GeneralAdminAccess("PSDEL")
  @Get("sessions") listSessions(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: ListPsdelQueryDto) { return this.service.listSessions(user, query); }
  @Post("sessions") createSession(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: CreateEducationSessionDto) { return this.service.createSession(user, body); }
  @Patch("sessions/:id") updateSession(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: CreateEducationSessionDto) { return this.service.updateSession(user, id, body); }
  @Post("sessions/:id/attendance") addAttendance(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: CreateAttendanceDto) { return this.service.addAttendance(user, id, body); }
  @GeneralAdminAccess("PSDEL")
  @Get("sessions/:id/attendance") listAttendance(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.service.listAttendance(user, id); }
  @Get("evidence") listEvidence(@CurrentUser() user: AuthenticatedPrincipal, @Query("entityType") entityType: string, @Query("entityId", ParseUUIDPipe) entityId: string) { return this.evidenceService.listEvidence(user, entityType, entityId); }
  @Post("evidence") @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_EVIDENCE_SIZE, files: 1, fields: 5, fieldSize: 16 * 1024, parts: 6 } }))
  createEvidence(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: PsdelEvidenceWriteDto, @UploadedFile() file?: EvidenceUpload) { return this.evidenceService.createEvidence(user, body, file); }
  @Post("evidence/:id/void") voidEvidence(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.evidenceService.voidEvidence(user, id); }
  @Get("evidence/:id/download") @Header("Cache-Control", "private, no-store")
  async downloadEvidence(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    const file = await this.evidenceService.downloadEvidence(user, id);
    return new StreamableFile(file.stream, { type: file.mimeType, disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}` });
  }
  @GeneralAdminAccess("PSDEL")
  @Get("exports/:dataset.csv")
  async exportCsv(@CurrentUser() user: AuthenticatedPrincipal, @Param("dataset") dataset: string, @Query() query: ListPsdelQueryDto, @Res({ passthrough: true }) response: { setHeader(name: string, value: string): void }) {
    const result = await this.exports.exportCsv(user, dataset, query);
    response.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(Buffer.from(result.content, "utf8"), {
      type: "text/csv; charset=utf-8",
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(result.fileName)}`,
    });
  }
}
