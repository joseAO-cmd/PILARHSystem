import { PsdelRecordAccessService } from "./psdel-record-access.service.js";
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { PrivateEvidenceStorage } from "../../infrastructure/files/private-evidence-storage.js";
import { detectFile, safeOriginalName, type EvidenceUpload, MAX_EVIDENCE_SIZE } from "../../infrastructure/files/evidence-file.js";
import { PsdelPrismaService } from "../../infrastructure/database/psdel-prisma.service.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import { PsdelService } from "./psdel.service.js";

@Injectable()
export class PsdelEvidenceService {
  constructor(private readonly psdel: PsdelPrismaService, private readonly records: PsdelService, private readonly access: PsdelRecordAccessService) {}

  private readonly storage = new PrivateEvidenceStorage(process.env.PSDEL_EVIDENCE_STORAGE_PATH, "psdel-evidence");

  async listEvidence(principal: AuthenticatedPrincipal, entityType: string, entityId: string) {
    this.access.assertArea(principal);
    await this.records.assertEvidenceParent(principal, entityType, entityId);
    const rows = await this.psdel.psdelEvidence.findMany({ where: { entityType, entityId, isVoided: false }, orderBy: { createdAt: "desc" } });
    return rows.map(({ storageKey, fileSize, ...row }) => ({ ...row, hasFile: Boolean(storageKey), fileSize: fileSize?.toString() ?? null }));
  }

  async createEvidence(principal: AuthenticatedPrincipal, input: { name: string; entityType: string; entityId: string; externalUrl?: string; observations?: string }, file?: EvidenceUpload) {
    this.access.assertArea(principal);
    await this.records.assertEvidenceParent(principal, input.entityType, input.entityId, true);
    const externalUrl = this.validateExternalUrl(input.externalUrl);
    if (!file && !externalUrl) throw new ConflictException("Adjunta un archivo o proporciona un enlace HTTPS.");
    if (file && externalUrl) throw new ConflictException("Registra un archivo o un enlace por evidencia, no ambos.");
    if (file && file.size > MAX_EVIDENCE_SIZE) throw new ConflictException("El archivo supera el máximo de 30 MB.");
    const detected = file ? detectFile(file) : null;
    const storageKey = detected ? `${randomUUID()}${detected.extension}` : null;
    if (file && storageKey) await this.storage.write(storageKey, file.buffer);
    try {
      const item = await this.psdel.$transaction(async (tx) => {
        const evidence = await tx.psdelEvidence.create({
          data: {
            entityType: input.entityType, entityId: input.entityId, name: input.name.trim(),
            externalUrl, observations: input.observations?.trim() || null, storageKey,
            originalName: file ? safeOriginalName(file.originalname) : null,
            mimeType: detected?.mimeType ?? null, fileSize: file ? BigInt(file.size) : null, createdById: principal.id,
          },
        });
        await this.access.audit(principal, "create", "evidence", evidence.id, tx);
        return evidence;
      });
      const { storageKey: _key, fileSize, ...safe } = item;
      return { ...safe, hasFile: Boolean(_key), fileSize: fileSize?.toString() ?? null };
    } catch (error) {
      if (storageKey) await this.storage.remove(storageKey).catch(() => undefined);
      throw error;
    }
  }

  async voidEvidence(principal: AuthenticatedPrincipal, id: string) {
    this.access.assertArea(principal);
    if (principal.role !== "administrador") throw new ForbiddenException("Solo la coordinación puede anular evidencias.");
    const item = await this.psdel.psdelEvidence.findFirst({ where: { id, isVoided: false } });
    if (!item) throw new NotFoundException("No se encontró la evidencia autorizada.");
    await this.records.assertEvidenceParent(principal, item.entityType, item.entityId, true);
    const changed = await this.psdel.psdelEvidence.update({ where: { id }, data: { isVoided: true } });
    await this.access.audit(principal, "void", "evidence", id);
    return { id: changed.id, isVoided: changed.isVoided };
  }

  async downloadEvidence(principal: AuthenticatedPrincipal, id: string) {
    this.access.assertArea(principal);
    const item = await this.psdel.psdelEvidence.findFirst({ where: { id, isVoided: false } });
    if (!item) throw new NotFoundException("No se encontró la evidencia autorizada.");
    await this.records.assertEvidenceParent(principal, item.entityType, item.entityId);
    if (!item.storageKey) throw new NotFoundException("Esta evidencia sólo cuenta con un enlace externo.");
    return { stream: this.storage.open(item.storageKey), mimeType: item.mimeType || "application/octet-stream", name: safeOriginalName(item.originalName || "evidencia") };
  }

  private validateExternalUrl(value?: string): string | null {
    if (!value?.trim()) return null;
    let url: URL;
    try { url = new URL(value.trim()); } catch { throw new ConflictException("El enlace no tiene un formato válido."); }
    if (url.protocol !== "https:" || url.username || url.password) throw new ConflictException("El enlace externo debe usar HTTPS y no incluir credenciales.");
    return url.toString();
  }

}
