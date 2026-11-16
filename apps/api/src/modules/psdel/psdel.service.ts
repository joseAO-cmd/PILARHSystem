import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { createReadStream } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { ProgramArea, UserRole } from "../../generated/prisma/client.js";
import { ProgramArea as PsdelArea, UserRole as PsdelUserRole } from "../../generated/psdel/client.js";
import { PsdelPrismaService } from "../../infrastructure/database/psdel-prisma.service.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import { detectFile, safeOriginalName, type EvidenceUpload, MAX_EVIDENCE_SIZE } from "../registry/evidences/evidences.service.js";
import type { CreateAttendanceDto, CreateEducationParticipantDto, CreateEducationSessionDto, CreateGagDto, CreatePgagDto, CreateQuarterReportDto, CreateRetiredGroupDto, ListPsdelQueryDto } from "./psdel.dto.js";

@Injectable()
export class PsdelService {
  constructor(private readonly psdel: PsdelPrismaService) {}
  private readonly evidenceRoot = resolve(process.env.PSDEL_EVIDENCE_STORAGE_PATH || join(process.cwd(), "private", "psdel-evidence"));

  private assertArea(principal: AuthenticatedPrincipal): void {
    this.psdel.assertConfigured();
    if (principal.area !== ProgramArea.PSDEL) throw new ForbiddenException("Este módulo sólo está disponible para cuentas PSDEL.");
  }

  private owned(principal: AuthenticatedPrincipal) {
    return { OR: [{ createdById: principal.id }, { assignedUserId: principal.id }] };
  }

  private scope(principal: AuthenticatedPrincipal) {
    return principal.role === UserRole.administrador ? {} : this.owned(principal);
  }

  async listAssignableUsers(principal: AuthenticatedPrincipal) {
    this.assertArea(principal);
    if (principal.role !== UserRole.administrador) throw new ForbiddenException("Sólo un administrador PSDEL puede asignar registros.");
    return this.psdel.user.findMany({ where: { area: PsdelArea.PSDEL, role: PsdelUserRole.user, isActive: true }, select: { id: true, email: true }, orderBy: { email: "asc" } });
  }

  async summary(principal: AuthenticatedPrincipal) {
    this.assertArea(principal);
    const scope = this.scope(principal);
    const [gags, pgags, retiredGroups, participants, sessions, quarterReports] = await Promise.all([
      this.psdel.gagGroup.count({ where: scope }), this.psdel.pgag.count({ where: scope }),
      this.psdel.retiredGroup.count({ where: scope }), this.psdel.educationParticipant.count({ where: scope }),
      this.psdel.educationSession.count({ where: scope }),
      this.psdel.gagQuarterReport.count({ where: { gagGroup: { is: scope } } }),
    ]);
    return { gags, pgags, retiredGroups, participants, sessions, quarterReports, generatedAt: new Date().toISOString() };
  }

  private async assertAssignable(principal: AuthenticatedPrincipal, assignedUserId?: string): Promise<string | null> {
    if (principal.role !== UserRole.administrador) return principal.id;
    if (!assignedUserId) return null;
    const account = await this.psdel.user.findFirst({ where: { id: assignedUserId, area: PsdelArea.PSDEL, role: PsdelUserRole.user, isActive: true }, select: { id: true } });
    if (!account) throw new ForbiddenException("Sólo puedes asignar registros a una cuenta PSDEL habilitada.");
    return account.id;
  }

  async listGags(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto) {
    this.assertArea(principal);
    const search = query.search.trim();
    const where = { AND: [this.scope(principal), ...(search ? [{ OR: [{ name: { contains: search, mode: "insensitive" as const } }, { municipality: { contains: search, mode: "insensitive" as const } }] }] : [])] };
    const groups = await this.psdel.gagGroup.findMany({ where, orderBy: [{ municipality: "asc" }, { name: "asc" }], take: 200, include: { _count: { select: { reports: true } } } });
    return { items: groups, pageSize: 200 };
  }

  async createGag(principal: AuthenticatedPrincipal, input: CreateGagDto) {
    this.assertArea(principal);
    const assignedUserId = await this.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, ...fields } = input;
    const item = await this.psdel.gagGroup.create({ data: { ...fields, startedAt: input.startedAt ? new Date(input.startedAt) : undefined, createdById: principal.id, assignedUserId } });
    await this.audit(principal, "create", "gag_group", item.id);
    return item;
  }

  async createPgag(principal: AuthenticatedPrincipal, input: CreatePgagDto) {
    this.assertArea(principal);
    const assignedUserId = await this.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, createdOn, ...fields } = input;
    const item = await this.psdel.pgag.create({ data: { ...fields, createdOn: createdOn ? new Date(createdOn) : undefined, createdById: principal.id, assignedUserId } });
    await this.audit(principal, "create", "pgag", item.id);
    return item;
  }

  async createRetired(principal: AuthenticatedPrincipal, input: CreateRetiredGroupDto) {
    this.assertArea(principal);
    const assignedUserId = await this.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, startedAt, retiredAt, ...fields } = input;
    const item = await this.psdel.retiredGroup.create({ data: { ...fields, startedAt: startedAt ? new Date(startedAt) : undefined, retiredAt: retiredAt ? new Date(retiredAt) : undefined, createdById: principal.id, assignedUserId } });
    await this.audit(principal, "create", "retired_group", item.id);
    return item;
  }

  async listGagReports(principal: AuthenticatedPrincipal, gagGroupId: string) {
    this.assertArea(principal);
    await this.findGag(principal, gagGroupId);
    return this.psdel.gagQuarterReport.findMany({ where: { gagGroupId }, orderBy: [{ year: "desc" }, { quarter: "desc" }], include: { months: { orderBy: { month: "asc" } } } });
  }

  async createGagReport(principal: AuthenticatedPrincipal, gagGroupId: string, input: CreateQuarterReportDto) {
    this.assertArea(principal);
    await this.findGag(principal, gagGroupId);
    const { months, ...report } = input;
    const item = await this.psdel.gagQuarterReport.upsert({
      where: { gagGroupId_year_quarter: { gagGroupId, year: input.year, quarter: input.quarter } },
      create: { ...report, gagGroupId, createdById: principal.id, months: { create: months?.map((month) => ({ ...month })) ?? [] } },
      update: { ...report, months: months ? { deleteMany: {}, create: months.map((month) => ({ ...month })) } : undefined },
      include: { months: { orderBy: { month: "asc" } } },
    });
    await this.audit(principal, "upsert", "gag_quarter_report", item.id);
    return item;
  }

  async listPgags(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto) {
    this.assertArea(principal);
    const search = query.search.trim();
    const items = await this.psdel.pgag.findMany({
      where: { ...this.scope(principal), ...(search ? { name: { contains: search, mode: "insensitive" } } : {}) },
      orderBy: { name: "asc" }, take: 200, include: { memberships: true },
    });
    return { items, pageSize: 200 };
  }

  async listRetired(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto) {
    this.assertArea(principal);
    const search = query.search.trim();
    const items = await this.psdel.retiredGroup.findMany({
      where: { AND: [this.scope(principal), ...(search ? [{ OR: [{ name: { contains: search, mode: "insensitive" as const } }, { municipality: { contains: search, mode: "insensitive" as const } }] }] : [])] },
      orderBy: [{ retiredAt: "desc" }, { name: "asc" }], take: 200,
    });
    return { items, pageSize: 200 };
  }

  async listParticipants(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto) {
    this.assertArea(principal);
    const search = query.search.trim();
    const items = await this.psdel.educationParticipant.findMany({
      where: { AND: [this.scope(principal), ...(search ? [{ OR: [{ fullName: { contains: search, mode: "insensitive" as const } }, { location: { contains: search, mode: "insensitive" as const } }] }] : [])] },
      orderBy: { fullName: "asc" }, take: 200,
    });
    return { items, pageSize: 200 };
  }

  async createParticipant(principal: AuthenticatedPrincipal, input: CreateEducationParticipantDto) {
    this.assertArea(principal);
    const assignedUserId = await this.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, ...fields } = input;
    const item = await this.psdel.educationParticipant.create({ data: { ...fields, createdById: principal.id, assignedUserId } });
    await this.audit(principal, "create", "education_participant", item.id);
    return item;
  }

  async listSessions(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto) {
    this.assertArea(principal);
    const search = query.search.trim();
    const items = await this.psdel.educationSession.findMany({
      where: { AND: [this.scope(principal), ...(search ? [{ OR: [{ title: { contains: search, mode: "insensitive" as const } }, { municipality: { contains: search, mode: "insensitive" as const } }] }] : [])] },
      orderBy: [{ heldAt: "desc" }, { title: "asc" }], take: 200, include: { _count: { select: { attendances: true } } },
    });
    return { items, pageSize: 200 };
  }

  async createSession(principal: AuthenticatedPrincipal, input: CreateEducationSessionDto) {
    this.assertArea(principal);
    const assignedUserId = await this.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, ...fields } = input;
    const item = await this.psdel.educationSession.create({ data: { ...fields, heldAt: input.heldAt ? new Date(input.heldAt) : undefined, createdById: principal.id, assignedUserId } });
    await this.audit(principal, "create", "education_session", item.id);
    return item;
  }

  async addAttendance(principal: AuthenticatedPrincipal, sessionId: string, input: CreateAttendanceDto) {
    this.assertArea(principal);
    const session = await this.psdel.educationSession.findFirst({ where: { id: sessionId, ...this.scope(principal) } });
    if (!session) throw new NotFoundException("No se encontró la jornada dentro de tus registros autorizados.");
    const participant = await this.psdel.educationParticipant.findFirst({ where: { id: input.participantId, ...this.scope(principal) } });
    if (!participant) throw new NotFoundException("No se encontró la persona dentro de tus registros autorizados.");
    const item = await this.psdel.educationAttendance.upsert({
      where: { sessionId_participantId: { sessionId, participantId: input.participantId } },
      create: { sessionId, participantId: input.participantId, status: input.status, notes: input.notes, createdById: principal.id },
      update: { status: input.status, notes: input.notes },
    });
    await this.audit(principal, "upsert", "education_attendance", item.id);
    return item;
  }

  async listEvidence(principal: AuthenticatedPrincipal, entityType: string, entityId: string) {
    this.assertArea(principal);
    await this.assertEvidenceParent(principal, entityType, entityId);
    const rows = await this.psdel.psdelEvidence.findMany({ where: { entityType, entityId, isVoided: false }, orderBy: { createdAt: "desc" } });
    return rows.map(({ storageKey, fileSize, ...row }) => ({ ...row, hasFile: Boolean(storageKey), fileSize: fileSize?.toString() ?? null }));
  }

  async createEvidence(principal: AuthenticatedPrincipal, input: { name: string; entityType: string; entityId: string; externalUrl?: string; observations?: string }, file?: EvidenceUpload) {
    this.assertArea(principal);
    await this.assertEvidenceParent(principal, input.entityType, input.entityId);
    const externalUrl = this.validateExternalUrl(input.externalUrl);
    if (!file && !externalUrl) throw new ConflictException("Adjunta un archivo o proporciona un enlace HTTPS.");
    if (file && externalUrl) throw new ConflictException("Registra un archivo o un enlace por evidencia, no ambos.");
    if (file && file.size > MAX_EVIDENCE_SIZE) throw new ConflictException("El archivo supera el máximo de 30 MB.");
    const detected = file ? detectFile(file) : null;
    const storageKey = detected ? `${randomUUID()}${detected.extension}` : null;
    const storagePath = storageKey ? join(this.evidenceRoot, storageKey) : null;
    if (file && storagePath) {
      await mkdir(this.evidenceRoot, { recursive: true });
      await writeFile(storagePath, file.buffer, { flag: "wx", mode: 0o600 });
    }
    try {
      const item = await this.psdel.psdelEvidence.create({
        data: {
          entityType: input.entityType, entityId: input.entityId, name: input.name.trim(),
          externalUrl, observations: input.observations?.trim() || null, storageKey,
          originalName: file ? safeOriginalName(file.originalname) : null,
          mimeType: detected?.mimeType ?? null, fileSize: file ? BigInt(file.size) : null, createdById: principal.id,
        },
      });
      await this.audit(principal, "create", "evidence", item.id);
      const { storageKey: _key, fileSize, ...safe } = item;
      return { ...safe, hasFile: Boolean(_key), fileSize: fileSize?.toString() ?? null };
    } catch (error) {
      if (storagePath) await unlink(storagePath).catch(() => undefined);
      throw error;
    }
  }

  async voidEvidence(principal: AuthenticatedPrincipal, id: string) {
    this.assertArea(principal);
    const item = await this.psdel.psdelEvidence.findFirst({ where: { id, isVoided: false } });
    if (!item) throw new NotFoundException("No se encontró la evidencia autorizada.");
    await this.assertEvidenceParent(principal, item.entityType, item.entityId);
    const changed = await this.psdel.psdelEvidence.update({ where: { id }, data: { isVoided: true } });
    await this.audit(principal, "void", "evidence", id);
    return { id: changed.id, isVoided: changed.isVoided };
  }

  async downloadEvidence(principal: AuthenticatedPrincipal, id: string) {
    this.assertArea(principal);
    const item = await this.psdel.psdelEvidence.findFirst({ where: { id, isVoided: false } });
    if (!item) throw new NotFoundException("No se encontró la evidencia autorizada.");
    await this.assertEvidenceParent(principal, item.entityType, item.entityId);
    if (!item.storageKey) throw new NotFoundException("Esta evidencia sólo cuenta con un enlace externo.");
    const path = resolve(this.evidenceRoot, item.storageKey);
    if (!path.startsWith(`${this.evidenceRoot}${process.platform === "win32" ? "\\" : "/"}`)) throw new NotFoundException("No se encontró el archivo.");
    return { stream: createReadStream(path), mimeType: item.mimeType || "application/octet-stream", name: safeOriginalName(item.originalName || "evidencia") };
  }

  async exportCsv(principal: AuthenticatedPrincipal, dataset: string, query: ListPsdelQueryDto) {
    this.assertArea(principal);
    const search = query.search.trim();
    let rows: Array<Record<string, unknown>>;
    let fileName: string;
    if (dataset === "gags") {
      fileName = "psdel-gags.csv";
      rows = await this.psdel.gagGroup.findMany({ where: { AND: [this.scope(principal), ...(search ? [{ OR: [{ name: { contains: search, mode: "insensitive" as const } }, { municipality: { contains: search, mode: "insensitive" as const } }] }] : [])] }, orderBy: { name: "asc" }, take: 5000, select: { name: true, municipality: true, community: true, meetingDay: true, meetingTime: true, startedAt: true, womenCount: true, girlsCount: true, boysCount: true, weeklySavingsQuota: true, status: true } }) as unknown as Array<Record<string, unknown>>;
    } else if (dataset === "pgags") {
      fileName = "psdel-pgags.csv";
      rows = await this.psdel.pgag.findMany({ where: { AND: [this.scope(principal), ...(search ? [{ name: { contains: search, mode: "insensitive" as const } }] : [])] }, orderBy: { name: "asc" }, take: 5000, select: { name: true, location: true, createdOn: true, monthlyContribution: true, quarterlyIncome: true, investmentType: true, actionPlanProgress: true, managementActions: true, coordinatingActors: true, meetingDay: true, meetingTime: true, representatives: true, volunteer: true, observations: true } }) as unknown as Array<Record<string, unknown>>;
    } else if (dataset === "retired-groups") {
      fileName = "psdel-grupos-retirados.csv";
      rows = await this.psdel.retiredGroup.findMany({ where: { AND: [this.scope(principal), ...(search ? [{ OR: [{ name: { contains: search, mode: "insensitive" as const } }, { municipality: { contains: search, mode: "insensitive" as const } }] }] : [])] }, orderBy: { name: "asc" }, take: 5000, select: { kind: true, name: true, municipality: true, community: true, startedAt: true, retiredAt: true, womenCount: true, girlsCount: true, boysCount: true, finalSavings: true, finalLoans: true, reason: true } }) as unknown as Array<Record<string, unknown>>;
    } else if (dataset === "participants") {
      fileName = "psdel-participantes.csv";
      rows = await this.psdel.educationParticipant.findMany({ where: { AND: [this.scope(principal), ...(search ? [{ OR: [{ fullName: { contains: search, mode: "insensitive" as const } }, { location: { contains: search, mode: "insensitive" as const } }] }] : [])] }, orderBy: { fullName: "asc" }, take: 5000, select: { fullName: true, gender: true, phone: true, location: true, economicActivity: true } }) as unknown as Array<Record<string, unknown>>;
    } else if (dataset === "sessions") {
      fileName = "psdel-jornadas.csv";
      rows = await this.psdel.educationSession.findMany({ where: { AND: [this.scope(principal), ...(search ? [{ OR: [{ title: { contains: search, mode: "insensitive" as const } }, { municipality: { contains: search, mode: "insensitive" as const } }] }] : [])] }, orderBy: { title: "asc" }, take: 5000, select: { title: true, heldAt: true, municipality: true, community: true, topics: true, technician: true, observations: true } }) as unknown as Array<Record<string, unknown>>;
    } else {
      throw new NotFoundException("No existe ese conjunto de exportación.");
    }
    const content = toCsv(rows);
    await this.audit(principal, "export_csv", dataset, principal.id);
    return { fileName, content: `\uFEFF${content}` };
  }

  private async assertEvidenceParent(principal: AuthenticatedPrincipal, entityType: string, entityId: string): Promise<void> {
    const parent = entityType === "gag_group"
      ? await this.psdel.gagGroup.findFirst({ where: { id: entityId, ...this.scope(principal) }, select: { id: true } })
      : entityType === "education_session"
        ? await this.psdel.educationSession.findFirst({ where: { id: entityId, ...this.scope(principal) }, select: { id: true } })
        : null;
    if (!parent) throw new NotFoundException("No se encontró el registro dentro de tus registros autorizados.");
  }

  private validateExternalUrl(value?: string): string | null {
    if (!value?.trim()) return null;
    let url: URL;
    try { url = new URL(value.trim()); } catch { throw new ConflictException("El enlace no tiene un formato válido."); }
    if (url.protocol !== "https:" || url.username || url.password) throw new ConflictException("El enlace externo debe usar HTTPS y no incluir credenciales.");
    return url.toString();
  }

  private async findGag(principal: AuthenticatedPrincipal, id: string) {
    const item = await this.psdel.gagGroup.findFirst({ where: { id, ...this.scope(principal) } });
    if (!item) throw new NotFoundException("No se encontró el grupo dentro de tus registros autorizados.");
    return item;
  }

  private async audit(principal: AuthenticatedPrincipal, action: string, entity: string, entityId: string): Promise<void> {
    await this.psdel.psdelAuditLog.create({ data: { actorId: principal.id, action, entity, entityId } });
  }
}

function toCsv(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return "";
  const columns = Object.keys(rows[0]);
  const escape = (value: unknown) => {
    const raw = value instanceof Date ? value.toISOString().slice(0, 10) : typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "");
    const guarded = /^[=+@\-\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${guarded.replace(/"/g, '""')}"`;
  };
  return [columns.map(escape).join(","), ...rows.map((row) => columns.map((column) => escape(row[column])).join(","))].join("\r\n");
}
