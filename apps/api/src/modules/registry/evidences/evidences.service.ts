import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { createReadStream } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { EvidenceReviewStatus, UserRole } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { RecordAccessPolicy } from "../../auth/record-access.policy.js";
import { AuditLogService } from "../common/audit-log.service.js";
import { activityAccessWhere } from "../common/access-filters.js";
import type { EvidenceWriteDto, RegistryListQueryDto } from "../registry.dto.js";

export type EvidenceUpload = { originalname: string; mimetype: string; size: number; buffer: Buffer };
export const MAX_EVIDENCE_SIZE = 30 * 1024 * 1024;

@Injectable()
export class EvidencesService {
  private readonly storageRoot = resolve(process.env.EVIDENCE_STORAGE_PATH || join(process.cwd(), "private", "evidence"));
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditLogService, private readonly access: RecordAccessPolicy) {}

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
    const storagePath = storageKey ? join(this.storageRoot, storageKey) : null;
    if (file && storagePath) {
      await mkdir(this.storageRoot, { recursive: true });
      await writeFile(storagePath, file.buffer, { flag: "wx", mode: 0o600 });
    }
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
      if (storagePath) await unlink(storagePath).catch(() => undefined);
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
    const storagePath = storageKey ? join(this.storageRoot, storageKey) : null;
    if (file && storagePath) {
      await mkdir(this.storageRoot, { recursive: true });
      await writeFile(storagePath, file.buffer, { flag: "wx", mode: 0o600 });
    }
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
      if ((file || externalUrl) && current.storageKey) await unlink(join(this.storageRoot, current.storageKey)).catch(() => undefined);
      return serializeEvidence(updated);
    } catch (error) {
      if (storagePath) await unlink(storagePath).catch(() => undefined);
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
    if (!evidence || !this.canReadActivity(principal, evidence.activity)) throw new NotFoundException("No se encontró la evidencia entre tus registros autorizados.");
    if (!evidence.storageKey) throw new NotFoundException("Esta evidencia sólo cuenta con un enlace externo.");
    const filePath = resolve(this.storageRoot, evidence.storageKey);
    if (!filePath.startsWith(`${this.storageRoot}${process.platform === "win32" ? "\\" : "/"}`)) throw new NotFoundException("No se encontró el archivo.");
    return { stream: createReadStream(filePath), mimeType: evidence.mimeType || "application/octet-stream", name: safeOriginalName(evidence.originalName || "evidencia") };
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

export function safeOriginalName(value: string) { return value.replace(/[\\/\r\n\u0000-\u001f]/g, "_").slice(0, 240) || "evidencia"; }

export function detectFile(file: EvidenceUpload): { mimeType: string; extension: string } {
  const bytes = file.buffer;
  const ext = extname(file.originalname).toLowerCase();
  const signatures: Array<{ ext: string[]; mime: string; match: () => boolean }> = [
    { ext: [".pdf"], mime: "application/pdf", match: () => bytes.subarray(0, 5).toString() === "%PDF-" },
    { ext: [".jpg", ".jpeg"], mime: "image/jpeg", match: () => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
    { ext: [".png"], mime: "image/png", match: () => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
    { ext: [".gif"], mime: "image/gif", match: () => ["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString()) },
    { ext: [".webp"], mime: "image/webp", match: () => bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP" },
    { ext: [".bmp"], mime: "image/bmp", match: () => bytes.subarray(0, 2).toString() === "BM" },
    { ext: [".tif", ".tiff"], mime: "image/tiff", match: () => ["49492a00", "4d4d002a"].includes(bytes.subarray(0, 4).toString("hex")) },
    { ext: [".avif"], mime: "image/avif", match: () => bytes.subarray(4, 8).toString() === "ftyp" && ["avif", "avis"].includes(bytes.subarray(8, 12).toString()) },
    { ext: [".heic", ".heif"], mime: "image/heic", match: () => bytes.subarray(4, 8).toString() === "ftyp" && ["heic", "heix", "hevc", "mif1", "msf1"].includes(bytes.subarray(8, 12).toString()) },
    { ext: [".ico"], mime: "image/vnd.microsoft.icon", match: () => bytes.subarray(0, 4).toString("hex") === "00000100" },
    { ext: [".svg"], mime: "image/svg+xml", match: () => /^\s*(?:<\?xml[^>]*>\s*)?<svg\b/i.test(bytes.subarray(0, 2048).toString("utf8")) },
    { ext: [".docx"], mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", match: () => isZip(bytes) && file.mimetype === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
    { ext: [".xlsx"], mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", match: () => isZip(bytes) && file.mimetype === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
    { ext: [".pptx"], mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", match: () => isZip(bytes) && file.mimetype === "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
    { ext: [".odt"], mime: "application/vnd.oasis.opendocument.text", match: () => isZip(bytes) && file.mimetype === "application/vnd.oasis.opendocument.text" },
    { ext: [".ods"], mime: "application/vnd.oasis.opendocument.spreadsheet", match: () => isZip(bytes) && file.mimetype === "application/vnd.oasis.opendocument.spreadsheet" },
    { ext: [".odp"], mime: "application/vnd.oasis.opendocument.presentation", match: () => isZip(bytes) && file.mimetype === "application/vnd.oasis.opendocument.presentation" },
    { ext: [".doc", ".xls", ".ppt"], mime: "application/x-ole-storage", match: () => bytes.subarray(0, 8).toString("hex") === "d0cf11e0a1b11ae1" },
    { ext: [".txt"], mime: "text/plain", match: () => !bytes.subarray(0, 8192).includes(0) },
    { ext: [".csv"], mime: "text/csv", match: () => !bytes.subarray(0, 8192).includes(0) },
    { ext: [".md"], mime: "text/markdown", match: () => !bytes.subarray(0, 8192).includes(0) },
    { ext: [".xml"], mime: "application/xml", match: () => /^\s*(?:<\?xml|<)/i.test(bytes.subarray(0, 2048).toString("utf8")) && !bytes.subarray(0, 8192).includes(0) },
    { ext: [".json"], mime: "application/json", match: () => /^\s*[\[{]/.test(bytes.subarray(0, 2048).toString("utf8")) && !bytes.subarray(0, 8192).includes(0) },
    { ext: [".rtf"], mime: "application/rtf", match: () => bytes.subarray(0, 5).toString() === "{\\rtf" },
  ];
  const found = signatures.find((entry) => entry.ext.includes(ext) && entry.match());
  if (!found) throw new ConflictException("El formato no coincide con un documento o imagen admitido. Comprueba el archivo e inténtalo de nuevo.");
  return { mimeType: found.mime, extension: ext === ".jpeg" ? ".jpg" : ext };
}

function isZip(bytes: Buffer) { return bytes[0] === 0x50 && bytes[1] === 0x4b && [0x03, 0x05, 0x07].includes(bytes[2]) && [0x04, 0x06, 0x08].includes(bytes[3]); }

function serializeEvidence<T extends { fileSize: bigint | null; storageKey?: string | null }>(evidence: T) {
  const { storageKey, fileSize, ...safe } = evidence;
  return { ...safe, hasFile: Boolean(storageKey), fileSize: fileSize?.toString() ?? null };
}
