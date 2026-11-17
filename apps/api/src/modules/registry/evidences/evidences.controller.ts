import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { CurrentUser } from "../../auth/auth.decorators.js";
import { CadeModulesGuard } from "../../auth/cade-modules.guard.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { EvidenceReviewStatus } from "../../../generated/prisma/client.js";
import { EvidenceListQueryDto, EvidenceStatusDto, EvidenceWriteDto } from "../registry.dto.js";
import { EvidencesService, MAX_EVIDENCE_SIZE, type EvidenceUpload } from "./evidences.service.js";

@Controller("evidences")
@UseGuards(new CadeModulesGuard())
export class EvidencesController {
  constructor(private readonly evidences: EvidencesService) {}

  @Get("activity/:activityId")
  list(@CurrentUser() user: AuthenticatedPrincipal, @Param("activityId", ParseUUIDPipe) activityId: string, @Query() query: EvidenceListQueryDto) { return this.evidences.listForActivity(user, activityId, query.includeVoided); }

  @Post("activity/:activityId")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_EVIDENCE_SIZE, files: 1, fields: 5, fieldSize: 16 * 1024, parts: 6 } }))
  create(@CurrentUser() user: AuthenticatedPrincipal, @Param("activityId", ParseUUIDPipe) activityId: string, @Body() body: EvidenceWriteDto, @UploadedFile() file?: EvidenceUpload) {
    return this.evidences.create(user, activityId, body, file);
  }

  @Patch(":id")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_EVIDENCE_SIZE, files: 1, fields: 5, fieldSize: 16 * 1024, parts: 6 } }))
  update(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: EvidenceWriteDto, @UploadedFile() file?: EvidenceUpload) {
    return this.evidences.update(user, id, body, file);
  }

  @Patch(":id/review")
  setReview(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: EvidenceStatusDto) { return this.evidences.setReviewStatus(user, id, body.reviewStatus as EvidenceReviewStatus); }

  @Post(":id/void")
  void(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) { return this.evidences.void(user, id); }

  @Get(":id/download")
  @Header("Cache-Control", "private, no-store")
  async download(@CurrentUser() user: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    const file = await this.evidences.download(user, id);
    return new StreamableFile(file.stream, { type: file.mimeType, disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}` });
  }
}
