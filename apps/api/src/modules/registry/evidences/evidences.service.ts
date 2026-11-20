import { PrivateEvidenceStorage } from "../../../infrastructure/files/private-evidence-storage.js";
import { detectFile, safeOriginalName, MAX_EVIDENCE_SIZE, type EvidenceUpload } from "../../../infrastructure/files/evidence-file.js";
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { EvidenceReviewStatus, UserRole } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { RecordAccessPolicy } from "../../auth/record-access.policy.js";
import { AuditLogService } from "../common/audit-log.service.js";
import { activityAccessWhere } from "../common/access-filters.js";
import type { EvidenceWriteDto, RegistryListQueryDto } from "../registry.dto.js";

@Injectable()
export class EvidencesService {
  private readonly storage = new PrivateEvidenceStorage(process.env.EVIDENCE_STORAGE_PATH, "evidence");
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditLogService, private readonly access: RecordAccessPolicy) {}

  async list(principal: AuthenticatedPrincipal, includeVoided: boolean) {
    const rows = await this.prisma.evidence.findMany({
      where: { area: principal.area, activity: activityAccessWhere(principal), ...(includeVoided ? {} : { isVoided: false }) },
      select: evidenceSelect,
      orderBy: { createdAt: "desc" },
    });
    return rows.map(serializeEvidence);
  }

  async getForEdit(principal: AuthenticatedPrincipal, id: string) {
    const row = await this.prisma.evidence.findFirst({ where: { id, area: principal.area, isVoided: false }, select: evidenceSelect });
    if (!row) throw new NotFoundException("No se encontró la evidencia.");
    await this.getActivity(principal, row.activityId, true);
    return serializeEvidence(row);
  }

  async listForActivity(principal: AuthenticatedPrincipal, activityId: string, includeVoided = false) {
    await this.getActivity(principal, activityId, false);
    const rows = await this.prisma.evidence.findMany({ where: { activityId, area: principal.area, ...(includeVoided ? {} : { isVoided: false }) }, select: evidenceSelect, orderBy: [{ createdAt: "desc" }] });
    return rows.map(serializeEvidence);
  }

  async create(principal: AuthenticatedPrincipal, activityId: string, input: EvidenceWriteDto, file?: EvidenceUpload) {
    await this.getActivity(principal, activityId, true);
    const externalUrl = this.validateUrl(input.externalUrl);
    if (!file && !externalUrl) throw new ConflictException("Adjunta un archivo o proporciona un enlace HTTPS.");
    if (file && externalUrl) throw new ConflictException("Registra un archivo o un enlace por evidencia, no ambos.");
    const evidenceType = await this.prisma.catalogItem.findFirst({ where: { area: principal.area, type: "evidence_type", name: input.type.trim(), isActive: true }, select: { id: true } });
    if (!evidenceType) throw new ConflictException("Selecciona un tipo de evidencia activo en los catálogos de tu ámbito.");
    if (input.reviewStatus === EvidenceReviewStatus.complete && principal.role !== UserRole.administrador) throw new ForbiddenException("Sólo un administrador puede marcar una evidencia como completa.");
    if (file && file.size > MAX_EVIDENCE_SIZE) throw new ConflictException("El archivo supera el máximo de 30 MB.");
    const detected = file ? detectFile(file) : null;
    const storageKey = detected ? `${randomUUID()}${detected.extension}` : null;
    if (file && storageKey) await this.storage.write(storageKey, file.buffer);
    try {
      const item = await this.prisma.$transaction(async (tx) => {
        const item = await tx.evidence.create({
          data: {
            area: principal.area, activityId, name: input.name.trim(), type: input.type.trim(),
            reviewStatus: input.reviewStatus ?? EvidenceReviewStatus.pending, externalUrl,
            storageKey, originalName: file ? safeOriginalName(file.originalname) : null,
            mimeType: detected?.mimeType ?? null, fileSize: file ? BigInt(file.size) : null,
            observations: input.observations?.trim() || null, createdById: principal.id,
          }, select: evidenceSelect,
        });
        await this.audit.record(tx, principal, "evidence", item.id, "created", ["activityId", "name", "type", "reviewStatus", ...(file ? ["file"] : []), ...(externalUrl ? ["externalUrl"] : [])]);
        return item;
      });
      return serializeEvidence(item);
    } catch (error) {
      if (storageKey) await this.storage.remove(storageKey).catch(() => undefined);
      throw error;
    }
  }

  async update(principal: AuthenticatedPrincipal, id: string, input: EvidenceWriteDto, file?: EvidenceUpload) {
    const current = await this.prisma.evidence.findFirst({ where: { id, area: principal.area, isVoided: false }, include: { activity: { include: { assignments: true } } } });
    if (!current || !this.canReadActivity(principal, current.activity)) throw new NotFoundException("No se encontró la evidencia entre tus registros autorizados.");
    if (!this.access.canEdit(principal, { area: current.activity.area, createdById: current.activity.createdById, assignedUserIds: current.activity.assignments.map((assignment) => assignment.userId) })) throw new ForbiddenException("No tienes permiso para modificar esta evidencia.");
    if (current.activity.status === "cancelled") throw new ConflictException("No se pueden modificar evidencias de una actividad anulada.");
    if (input.reviewStatus !== undefined && input.reviewStatus !== current.reviewStatus && principal.role !== UserRole.administrador) throw new ForbiddenException("Sólo un administrador puede cambiar el estado de revisión.");
    if (input.reviewStatus === EvidenceReviewStatus.complete && principal.role !== UserRole.administrador) throw new ForbiddenException("Sólo un administrador puede marcar una evidencia como completa.");
    const externalUrl = this.validateUrl(input.externalUrl);
    if (file && externalUrl) throw new ConflictException("Registra un archivo o un enlace por evidencia, no ambos.");
    if (!file && !externalUrl && !current.storageKey) throw new ConflictException("La evidencia debe conservar un archivo o enlace de soporte.");
    const evidenceType = await this.prisma.catalogItem.findFirst({ where: { area: principal.area, type: "evidence_type", name: input.type.trim(), isActive: true }, select: { id: true } });
    if (!evidenceType) throw new ConflictException("Selecciona un tipo de evidencia activo en los catálogos de tu ámbito.");
    if (file && file.size > MAX_EVIDENCE_SIZE) throw new ConflictException("El archivo supera el máximo de 30 MB.");
    const detected = file ? detectFile(file) : null;
    const storageKey = detected ? `${randomUUID()}${detected.extension}` : undefined;
    if (file && storageKey) await this.storage.write(storageKey, file.buffer);
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const item = await tx.evidence.update({ where: { id, area: principal.area }, data: {
          name: input.name.trim(), type: input.type.trim(),
          ...(input.reviewStatus !== undefined ? { reviewStatus: input.reviewStatus } : {}),
          externalUrl: file ? null : externalUrl,
          ...(file ? { storageKey, originalName: safeOriginalName(file.originalname), mimeType: detected!.mimeType, fileSize: BigInt(file.size) } : externalUrl ? { storageKey: null, originalName: null, mimeType: null, fileSize: null } : {}),
          observations: input.observations?.trim() || null, updatedById: principal.id,
        }, select: evidenceSelect });
        await this.audit.record(tx, principal, "evidence", id, "updated", ["name", "type", "reviewStatus", "externalUrl", "observations", ...(file ? ["file"] : [])]);
        return item;
      });
      if ((file || externalUrl) && current.storageKey) await this.storage.remove(current.storageKey).catch(() => undefined);
      return serializeEvidence(updated);
    } catch (error) {
      if (storageKey) await this.storage.remove(storageKey).catch(() => undefined);
      throw error;
    }
  }

  async setReviewStatus(principal: AuthenticatedPrincipal, id: string, reviewStatus: EvidenceReviewStatus) {
    const evidence = await this.prisma.evidence.findFirst({ where: { id, area: principal.area, isVoided: false }, include: { activity: { include: { assignments: true } } } });
    if (!evidence || !this.canReadActivity(principal, evidence.activity)) throw new NotFoundException("No se encontró la evidencia entre tus registros autorizados.");
    if (principal.role !== UserRole.administrador && !this.access.canEdit(principal, { area: evidence.activity.area, createdById: evidence.activity.createdById, assignedUserIds: evidence.activity.assignments.map((assignment) => assignment.userId) })) throw new ForbiddenException("No tienes permiso para modificar esta evidencia.");
    const item = await this.prisma.$transaction(async (tx) => {
      if (principal.role !== UserRole.administrador) throw new ForbiddenException("Sólo un administrador puede cambiar el estado de revisión.");
      const updated = await tx.evidence.update({ where: { id, area: principal.area }, data: { reviewStatus, updatedById: principal.id }, select: evidenceSelect });
      await this.audit.record(tx, principal, "evidence", id, "review_updated", ["reviewStatus"]);
      return updated;
    });
    return serializeEvidence(item);
  }

  async void(principal: AuthenticatedPrincipal, id: string) {
    const evidence = await this.prisma.evidence.findFirst({ where: { id, area: principal.area, isVoided: false }, include: { activity: { include: { assignments: true } } } });
    if (!evidence || !this.canReadActivity(principal, evidence.activity)) throw new NotFoundException("No se encontró la evidencia entre tus registros autorizados.");
    if (!this.access.canEdit(principal, { area: evidence.activity.area, createdById: evidence.activity.createdById, assignedUserIds: evidence.activity.assignments.map((assignment) => assignment.userId) })) throw new ForbiddenException("No tienes permiso para anular esta evidencia.");
    const item = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.evidence.update({ where: { id, area: principal.area }, data: { isVoided: true, updatedById: principal.id }, select: evidenceSelect });
      await this.audit.record(tx, principal, "evidence", id, "voided", ["isVoided"]);
      return updated;
    });
    return serializeEvidence(item);
  }

  async download(principal: AuthenticatedPrincipal, id: string) {
    const evidence = await this.prisma.evidence.findFirst({ where: { id, area: principal.area, isVoided: false }, include: { activity: { include: { assignments: true } } } });
    if (!evidence || (principal.generalAnalysis && evidence.activity.status !== "active") || !this.canReadActivity(principal, evidence.activity)) throw new NotFoundException("No se encontró la evidencia entre tus registros autorizados.");
    if (!evidence.storageKey) throw new NotFoundException("Esta evidencia sólo cuenta con un enlace externo.");
    return { stream: this.storage.open(evidence.storageKey), mimeType: evidence.mimeType || "application/octet-stream", name: safeOriginalName(evidence.originalName || "evidencia") };
  }

  private async getActivity(principal: AuthenticatedPrincipal, id: string, editing: boolean) {
    const activity = await this.prisma.activity.findFirst({ where: { AND: [activityAccessWhere(principal), { id, area: principal.area }] }, include: { assignments: true } });
    if (!activity || (editing ? !this.access.canEdit(principal, { area: activity.area, createdById: activity.createdById, assignedUserIds: activity.assignments.map((item) => item.userId) }) : !this.canReadActivity(principal, activity))) throw new NotFoundException("No se encontró la actividad entre tus registros autorizados.");
    if (editing && activity.status === "cancelled") throw new ConflictException("No se pueden modificar evidencias de una actividad anulada.");
    return activity;
  }

  private canReadActivity(principal: AuthenticatedPrincipal, activity: { area: typeof principal.area; createdById: string; assignments: { userId: string }[] }) {
    return this.access.canRead(principal, { area: activity.area, createdById: activity.createdById, assignedUserIds: activity.assignments.map((item) => item.userId) });
  }

  private validateUrl(value?: string) {
    if (!value?.trim()) return null;
    let url: URL;
    try { url = new URL(value.trim()); } catch { throw new ConflictException("El enlace no tiene un formato válido."); }
    if (url.protocol !== "https:" || url.username || url.password) throw new ConflictException("El enlace externo debe usar HTTPS y no incluir credenciales.");
    return url.toString();
  }
}

const evidenceSelect = { id: true, area: true, activityId: true, name: true, type: true, reviewStatus: true, storageKey: true, originalName: true, mimeType: true, fileSize: true, externalUrl: true, observations: true, isVoided: true, createdById: true, createdAt: true, updatedAt: true } as const;

function serializeEvidence<T extends { fileSize: bigint | null; storageKey?: string | null }>(evidence: T) {
  const { storageKey, fileSize, ...safe } = evidence;
  return { ...safe, hasFile: Boolean(storageKey), fileSize: fileSize?.toString() ?? null };
}
