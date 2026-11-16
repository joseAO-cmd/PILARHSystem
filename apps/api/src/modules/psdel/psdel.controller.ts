import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Query, Res, StreamableFile, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { CurrentUser } from "../auth/auth.decorators.js";
import { UserRole } from "../../generated/prisma/client.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import { CreateAttendanceDto, CreateEducationParticipantDto, CreateEducationSessionDto, CreateGagDto, CreatePgagDto, CreateQuarterReportDto, CreateRetiredGroupDto, ListPsdelQueryDto, PsdelEvidenceWriteDto } from "./psdel.dto.js";
import { PsdelService } from "./psdel.service.js";
import { MAX_EVIDENCE_SIZE, type EvidenceUpload } from "../registry/evidences/evidences.service.js";

@Controller("psdel")
export class PsdelController {
  constructor(private readonly service: PsdelService) {}

  @Get("gags") listGags(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: ListPsdelQueryDto) { return this.service.listGags(user, query); }
  @Get("assignable-users") listAssignableUsers(@CurrentUser() user: AuthenticatedPrincipal) { return this.service.listAssignableUsers(user); }
  @Get("summary") summary(@CurrentUser() user: AuthenticatedPrincipal) { return this.service.summary(user); }
  @Post("gags") createGag(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: CreateGagDto) { return this.service.createGag(user, body); }
  @Post("pgags") createPgag(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: CreatePgagDto) { return this.service.createPgag(user, body); }
  @Post("retired-groups") createRetired(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: CreateRetiredGroupDto) { return this.service.createRetired(user, body); }
  @Get("gags/:id/reports") listReports(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.service.listGagReports(user, id); }
  @Post("gags/:id/reports") createReport(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: CreateQuarterReportDto) { return this.service.createGagReport(user, id, body); }
  @Get("pgags") listPgags(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: ListPsdelQueryDto) { return this.service.listPgags(user, query); }
  @Get("retired-groups") listRetired(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: ListPsdelQueryDto) { return this.service.listRetired(user, query); }
  @Get("participants") listParticipants(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: ListPsdelQueryDto) { return this.service.listParticipants(user, query); }
  @Post("participants") createParticipant(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: CreateEducationParticipantDto) { return this.service.createParticipant(user, body); }
  @Get("sessions") listSessions(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: ListPsdelQueryDto) { return this.service.listSessions(user, query); }
  @Post("sessions") createSession(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: CreateEducationSessionDto) { return this.service.createSession(user, body); }
  @Post("sessions/:id/attendance") addAttendance(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: CreateAttendanceDto) { return this.service.addAttendance(user, id, body); }
  @Get("evidence") listEvidence(@CurrentUser() user: AuthenticatedPrincipal, @Query("entityType") entityType: string, @Query("entityId", ParseUUIDPipe) entityId: string) { return this.service.listEvidence(user, entityType, entityId); }
  @Post("evidence") @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_EVIDENCE_SIZE, files: 1, fields: 5, fieldSize: 16 * 1024, parts: 6 } }))
  createEvidence(@CurrentUser() user: AuthenticatedPrincipal, @Body() body: PsdelEvidenceWriteDto, @UploadedFile() file?: EvidenceUpload) { return this.service.createEvidence(user, body, file); }
  @Post("evidence/:id/void") voidEvidence(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.service.voidEvidence(user, id); }
  @Get("evidence/:id/download") @Header("Cache-Control", "private, no-store")
  async downloadEvidence(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    const file = await this.service.downloadEvidence(user, id);
    return new StreamableFile(file.stream, { type: file.mimeType, disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}` });
  }
  @Get("exports/:dataset.csv")
  async exportCsv(@CurrentUser() user: AuthenticatedPrincipal, @Param("dataset") dataset: string, @Query() query: ListPsdelQueryDto, @Res({ passthrough: true }) response: { setHeader(name: string, value: string): void }) {
    const result = await this.service.exportCsv(user, dataset, query);
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(result.fileName)}`);
    response.setHeader("Cache-Control", "private, no-store");
    return result.content;
  }
}
