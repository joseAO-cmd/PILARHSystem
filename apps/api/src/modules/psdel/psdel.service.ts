import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ProgramArea, Prisma, UserRole } from "../../generated/psdel/client.js";
import { PsdelPrismaService } from "../../infrastructure/database/psdel-prisma.service.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import type { CreateAttendanceDto, CreateEducationParticipantDto, CreateEducationSessionDto, ListPsdelQueryDto, RegisterPsdelParticipantDto } from "./psdel.dto.js";
import { PsdelGroupsService } from "./psdel-groups.service.js";
import { PsdelRecordAccessService } from "./psdel-record-access.service.js";

type PsdelSource = NonNullable<ListPsdelQueryDto["source"]>;

function participantSource(source?: PsdelSource): Prisma.EducationParticipantWhereInput {
  if (!source) return {};
  const linked = { attendances: { some: { session: { registrationSource: source } } } };
  // Standalone participants are created by the financial education endpoint.
  return source === "gag" ? linked : { OR: [linked, { attendances: { none: {} } }] };
}

@Injectable()
export class PsdelService {
  constructor(
    private readonly psdel: PsdelPrismaService,
    private readonly access: PsdelRecordAccessService,
    private readonly groups: PsdelGroupsService,
  ) {}

  private consultationModule(principal: AuthenticatedPrincipal, requested?: PsdelSource): PsdelSource | undefined {
    this.access.assertArea(principal);
    if (requested) this.access.assertModule(principal, requested);
    if (principal.role === UserRole.administrador) return requested;
    const source = principal.psdelModule;
    if (!source || source === "rse") throw new ForbiddenException("Tu cuenta todavía no tiene un módulo PSDEL asignado.");
    return source;
  }

  private sessionScope(principal: AuthenticatedPrincipal, write = false, requested?: PsdelSource, dashboard = false): Prisma.EducationSessionWhereInput {
    if (principal.generalAnalysis && dashboard && !write) return requested ? { registrationSource: requested } : {};
    if (principal.generalAnalysis && (write || requested === "gag")) throw new ForbiddenException("Esta consulta corresponde a los reportes de Educación Financiera.");
    if (principal.generalAnalysis) return { registrationSource: "education" };
    const source = this.consultationModule(principal, requested);
    return { ...(source ? { registrationSource: source } : {}), ...(write ? this.access.scope(principal) : {}) };
  }

  participantsWhere(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto): Prisma.EducationParticipantWhereInput {
    const search = query.search.trim();
    return { AND: [
      { archivedAt: null },
      participantSource(this.consultationModule(principal, query.source)),
      ...(search ? [{ OR: [{ fullName: { contains: search, mode: "insensitive" as const } }, { location: { contains: search, mode: "insensitive" as const } }] }] : []),
    ] };
  }

  private owned(principal: AuthenticatedPrincipal) {
    return { createdById: principal.id };
  }

  private assertCoordinator(principal: AuthenticatedPrincipal) {
    this.access.assertArea(principal);
    if (principal.role !== UserRole.administrador) throw new ForbiddenException("Este módulo requiere el rol de coordinador PSDEL.");
  }

  async suggestParticipants(principal: AuthenticatedPrincipal, search: string) {
    this.access.assertModule(principal, "education");
    const name = search.trim();
    if (name.length < 2) return [];
    return this.psdel.educationParticipant.findMany({
      where: { archivedAt: null, attendances: { none: { session: { registrationSource: { not: "education" } } } }, fullName: { contains: name, mode: "insensitive" } },
      select: { id: true, fullName: true, gender: true, phone: true, location: true, economicActivity: true },
      orderBy: [{ fullName: "asc" }, { id: "asc" }],
      take: 8,
    });
  }

  async registrationOptions(principal: AuthenticatedPrincipal) {
    this.access.assertArea(principal);
    const [periods, reports, projects] = await Promise.all([
      (principal.generalAnalysis || this.access.canAccessModule(principal, "gag")) ? this.psdel.psdelPeriod.findMany({ select: { year: true, quarter: true, municipality: true, programLead: true, sponsor: true }, orderBy: [{ year: "desc" }, { quarter: "asc" }] }) : [],
      (principal.generalAnalysis || this.access.canAccessModule(principal, "gag")) ? this.psdel.gagQuarterReport.findMany({ distinct: ["year", "quarter"], select: { year: true, quarter: true } }) : [],
      this.access.canAccessModule(principal, "education") ? this.psdel.psdelProject.findMany({ orderBy: { name: "asc" } }) : [],
    ]);
    const existing = new Set(periods.map(({ year, quarter }) => `${year}:${quarter}`));
    return { periods: [...periods, ...reports.filter(({ year, quarter }) => !existing.has(`${year}:${quarter}`))], projects };
  }

  async registerParticipant(principal: AuthenticatedPrincipal, input: RegisterPsdelParticipantDto) {
    this.access.assertModule(principal, input.source);
    if (!input.sessionId && !input.group?.title.trim()) {
      throw new ConflictException(input.source === "education" ? "Ingresa el nombre de la actividad." : "Ingresa el nombre del grupo.");
    }
    if (input.source === "gag" && !input.sessionId && !input.pgag && !input.gag?.municipality.trim()) {
      throw new ConflictException("Ingresa el municipio del GAG.");
    }
    const { fullName, gender, phone, location, economicActivity } = input.participant;
    return this.psdel.$transaction(async (tx) => {
      if (input.project && input.newProject || input.period && input.newPeriod) {
        throw new ConflictException("Selecciona un registro existente o crea uno nuevo.");
      }
      const period = input.period ?? input.newPeriod;
      const project = input.project || input.newProject;
      if (input.source === "gag" && !period || input.source === "education" && !project) {
        throw new ConflictException("Selecciona o registra el trimestre o proyecto correspondiente.");
      }
      if (input.source === "education" && project) {
        if (input.newProject) await tx.psdelProject.upsert({ where: { name: project }, create: { name: project }, update: {} });
        else if (!await tx.psdelProject.findUnique({ where: { name: project } })) throw new NotFoundException("No se encontró el proyecto.");
      }
      if (input.source === "gag" && period) {
        const key = { year: period.year, quarter: period.quarter };
        if (input.newPeriod) await tx.psdelPeriod.upsert({
          where: { year_quarter: key }, create: period, update: {},
        });
        else {
          const savedPeriod = await tx.psdelPeriod.findUnique({ where: { year_quarter: key }, select: { year: true } });
          if (!savedPeriod && !await tx.gagQuarterReport.findFirst({ where: key, select: { id: true } })) {
            throw new NotFoundException("No se encontró el trimestre.");
          }
          const edits = {
            municipality: period.municipality ?? undefined,
            programLead: period.programLead ?? undefined,
            sponsor: period.sponsor ?? undefined,
          };
          if (Object.values(edits).some((value) => value !== undefined)) {
            await tx.psdelPeriod.upsert({ where: { year_quarter: key }, create: { ...key, ...edits }, update: edits });
          }
        }
      }
      const details = { fullName, gender, phone, location, economicActivity };
      let gagGroupId: string | undefined;
      let pgagId: string | undefined;
      if (input.gag && input.pgag) throw new ConflictException("Selecciona GAG o PGAG.");
      if (!input.sessionId && input.source === "gag" && input.pgag) {
        const { assignedUserId: _ignored, createdOn, representatives: _representatives, ...fields } = input.pgag;
        const group = await tx.pgag.create({ data: {
          ...fields, name: input.group!.title, createdOn: createdOn ? new Date(createdOn) : null,
          representatives: [{ name: fullName, phone: phone || null }], createdById: principal.id,
        }, select: { id: true } });
        pgagId = group.id;
        await this.access.audit(principal, "create", "pgag", group.id, tx);
      }
      if (!input.sessionId && input.source === "gag" && input.gag) {
        const { assignedUserId: _ignored, representatives, startedAt, ...gag } = input.gag;
        const record = await tx.gagGroup.create({ data: {
          ...gag, name: input.group!.title, municipality: input.group!.municipality || gag.municipality,
          community: input.group!.community, startedAt: startedAt ? new Date(startedAt) : undefined,
          representatives: (representatives ?? [{ name: fullName, phone: phone || null }]) as Prisma.InputJsonValue, createdById: principal.id,
        }, select: { id: true } });
        gagGroupId = record.id;
        await this.access.audit(principal, "create", "gag_group", record.id, tx);
      }
      const group = input.sessionId
        ? await tx.educationSession.findFirst({ where: { id: input.sessionId, ...this.access.scope(principal), registrationSource: input.source, archivedAt: null } })
        : await tx.educationSession.create({ data: {
          title: input.group!.title, municipality: input.group!.municipality, community: input.group!.community,
          heldAt: input.group!.heldAt ? new Date(input.group!.heldAt) : null,
          gagGroupId, pgagId, registrationSource: input.source, projectName: input.source === "gag" ? "84031 GAG" : project ?? "Educación Financiera",
          createdById: principal.id,
        } });
      if (!group) throw new NotFoundException("No se encontró el grupo autorizado.");
      if (input.source === "education" && project && (group.projectName ?? "Educación Financiera") !== project) {
        throw new ConflictException("La actividad seleccionada pertenece a otro proyecto.");
      }
      if (period && input.source === "gag" && group.gagGroupId) {
        const key = { gagGroupId: group.gagGroupId, year: period.year, quarter: period.quarter };
        if (input.quarterReport || !await tx.gagQuarterReport.findUnique({ where: { gagGroupId_year_quarter: key }, select: { id: true } })) {
          await this.groups.saveQuarterReport(tx, principal, group.gagGroupId, { ...input.quarterReport, year: period.year, quarter: period.quarter });
        }
      }
      if (period && input.source === "gag" && group.pgagId) {
        const key = { pgagId: group.pgagId, year: period.year, quarter: period.quarter };
        await tx.psdelPgagQuarter.upsert({
          where: { pgagId_year_quarter: key },
          create: { ...key, income: 0, expenses: 0, ...input.pgagReport }, update: input.pgagReport ?? {},
        });
        await this.access.audit(principal, "upsert", "pgag_quarter_report", group.pgagId, tx);
      }
      if (input.participantId && input.source !== "education") {
        throw new ConflictException("La selección de participantes existentes está disponible en Educación Financiera.");
      }
      const person = input.participantId
        ? await tx.educationParticipant.findFirst({
          where: { id: input.participantId, archivedAt: null, attendances: { none: { session: { registrationSource: { not: "education" } } } } },
          select: { id: true },
        })
        : await tx.educationParticipant.create({ data: { ...details, createdById: principal.id }, select: { id: true } });
      if (!person) throw new NotFoundException("No se encontró la persona autorizada.");
      const attendance = await tx.educationAttendance.upsert({
        where: { sessionId_participantId: { sessionId: group.id, participantId: person.id } },
        create: { sessionId: group.id, participantId: person.id, createdById: principal.id }, update: {}, select: { id: true },
      });
      await this.access.audit(principal, "register", "education_attendance", attendance.id, tx);
      return { groupId: group.id };
    });
  }

  async getSession(principal: AuthenticatedPrincipal, id: string) {
    this.access.assertArea(principal);
    const group = await this.psdel.educationSession.findFirst({ where: { id, ...this.sessionScope(principal), archivedAt: null }, include: {
      gagGroup: { select: { representatives: true } },
      pgag: { select: { representatives: true, memberships: { orderBy: { sourceGagName: "asc" }, select: { id: true, sourceGagName: true, representative: true, womenCount: true } } } },
    } });
    if (!group) throw new NotFoundException("No se encontró el grupo autorizado.");
    return group;
  }

  async archiveRecord(principal: AuthenticatedPrincipal, type: "participant" | "session", id: string) {
    this.assertCoordinator(principal);
    return this.psdel.$transaction(async (tx) => {
      const data = { archivedAt: new Date() };
      const result = type === "participant"
        ? await tx.educationParticipant.updateMany({ where: { id, archivedAt: null }, data })
        : await tx.educationSession.updateMany({ where: { id, ...this.sessionScope(principal, true), archivedAt: null }, data });
      if (!result.count) throw new NotFoundException("No se encontró el registro autorizado.");
      await this.access.audit(principal, "archive", type === "participant" ? "education_participant" : "education_session", id, tx);
      return { id };
    });
  }

  async listAssignableUsers(principal: AuthenticatedPrincipal) {
    this.access.assertArea(principal);
    if (principal.role !== UserRole.administrador) throw new ForbiddenException("Sólo un administrador PSDEL puede asignar registros.");
    return this.psdel.user.findMany({ where: { area: ProgramArea.PSDEL, role: UserRole.user, isActive: true }, select: { id: true, email: true }, orderBy: { email: "asc" } });
  }

  private sessionWhere(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto, dashboard = false): Prisma.EducationSessionWhereInput {
    const search = query.search.trim();
    if (query.from && query.until && query.from.slice(0, 10) > query.until.slice(0, 10)) {
      throw new ConflictException("La fecha inicial no puede ser posterior a la fecha final.");
    }
    return {
      ...this.sessionScope(principal, false, query.source, dashboard), archivedAt: null,
      ...(query.groupType === "pgag" ? { pgagId: { not: null } } : {}),
      heldAt: query.from || query.until ? { gte: query.from ? new Date(query.from) : undefined, lte: query.until ? new Date(query.until) : undefined } : undefined,
      AND: [
        ...(query.project ? [query.project === "Educación Financiera"
          ? { OR: [{ projectName: query.project }, { projectName: null, registrationSource: "education" }] }
          : { projectName: query.project }] : []),
        ...(search ? [{ OR: ["title", "municipality", "community", "projectName", "technician"].map((key) => ({ [key]: { contains: search, mode: "insensitive" } })) }] : []),
      ],
    };
  }

  analysisSessionWhere(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto) {
    this.assertAnalysis(principal);
    return this.sessionWhere(principal, query, true);
  }

  assertAnalysis(principal: AuthenticatedPrincipal): void {
    if (principal.generalAnalysis) this.access.assertArea(principal);
    else this.assertCoordinator(principal);
  }

  async getParticipant(principal: AuthenticatedPrincipal, id: string) {
    const person = await this.psdel.educationParticipant.findFirst({
      where: { id, archivedAt: null, ...participantSource(this.consultationModule(principal)) },
    });
    if (!person) throw new NotFoundException("No se encontró el participante.");
    return person;
  }

  async listParticipants(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto) {
    const where = this.participantsWhere(principal, query);
    const pageSize = 200;
    const page = query.page ?? 1;
    const [items, total] = await this.psdel.$transaction([
      this.psdel.educationParticipant.findMany({ where, orderBy: [{ fullName: "asc" }, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize }),
      this.psdel.educationParticipant.count({ where }),
    ]);
    return { items, pageSize, page, total };
  }

  async createParticipant(principal: AuthenticatedPrincipal, input: CreateEducationParticipantDto) {
    this.access.assertModule(principal, "education");
    const assignedUserId = await this.access.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, ...fields } = input;
    const item = await this.psdel.educationParticipant.create({ data: { ...fields, createdById: principal.id, assignedUserId } });
    await this.access.audit(principal, "create", "education_participant", item.id);
    return item;
  }

  async updateParticipant(principal: AuthenticatedPrincipal, id: string, input: CreateEducationParticipantDto) {
    this.assertCoordinator(principal);
    const existing = await this.psdel.educationParticipant.findFirst({ where: { id, archivedAt: null, ...this.access.scope(principal) }, select: { id: true } });
    if (!existing) throw new NotFoundException("No se encontró la persona dentro de tus registros autorizados.");
    const assignedUserId = await this.access.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, ...fields } = input;
    const item = await this.psdel.educationParticipant.update({ where: { id }, data: { ...fields, assignedUserId } });
    await this.access.audit(principal, "update", "education_participant", item.id);
    return item;
  }

  async listSessions(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto) {
    this.access.assertArea(principal);
    const items = await this.psdel.educationSession.findMany({
      where: this.sessionWhere(principal, query),
      orderBy: [{ heldAt: "desc" }, { title: "asc" }, { id: "asc" }],
      include: { _count: { select: { attendances: { where: { participant: { archivedAt: null } } } } }, pgag: { select: { _count: { select: { memberships: true } } } } },
    });
    return { items };
  }

  async createSession(principal: AuthenticatedPrincipal, input: CreateEducationSessionDto) {
    this.access.assertModule(principal, "education");
    const assignedUserId = await this.access.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, ...fields } = input;
    const item = await this.psdel.educationSession.create({ data: { ...fields, heldAt: input.heldAt ? new Date(input.heldAt) : undefined, createdById: principal.id, assignedUserId } });
    await this.access.audit(principal, "create", "education_session", item.id);
    return item;
  }

  async updateSession(principal: AuthenticatedPrincipal, id: string, input: CreateEducationSessionDto) {
    this.access.assertArea(principal);
    const existing = await this.psdel.educationSession.findFirst({ where: { id, archivedAt: null, ...this.sessionScope(principal, true) }, select: { id: true } });
    if (!existing) throw new NotFoundException("No se encontró la actividad dentro de tus registros autorizados.");
    const assignedUserId = await this.access.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, heldAt, ...fields } = input;
    const date = heldAt ? new Date(heldAt) : null;
    return this.psdel.$transaction(async (tx) => {
      const item = await tx.educationSession.update({ where: { id }, data: { ...fields, heldAt: date, assignedUserId } });
      if (item.gagGroupId) await tx.gagGroup.update({ where: { id: item.gagGroupId }, data: {
        name: item.title, municipality: item.municipality ?? "", community: item.community, startedAt: date,
      } });
      if (item.pgagId) await tx.pgag.update({ where: { id: item.pgagId }, data: { name: item.title, createdOn: date } });
      await this.access.audit(principal, "update", "education_session", item.id, tx);
      return item;
    });
  }

  async addAttendance(principal: AuthenticatedPrincipal, sessionId: string, input: CreateAttendanceDto) {
    this.access.assertArea(principal);
    const session = await this.psdel.educationSession.findFirst({ where: { id: sessionId, archivedAt: null, ...this.sessionScope(principal, true) } });
    if (!session) throw new NotFoundException("No se encontró la actividad dentro de tus registros autorizados.");
    const participant = await this.psdel.educationParticipant.findFirst({ where: { id: input.participantId, archivedAt: null, ...this.access.scope(principal), NOT: { attendances: { some: { session: { registrationSource: { not: session.registrationSource } } } } } } });
    if (!participant) throw new NotFoundException("No se encontró la persona dentro de tus registros autorizados.");
    const item = await this.psdel.educationAttendance.upsert({
      where: { sessionId_participantId: { sessionId, participantId: input.participantId } },
      create: { sessionId, participantId: input.participantId, status: input.status, notes: input.notes, createdById: principal.id },
      update: { status: input.status, notes: input.notes },
    });
    await this.access.audit(principal, "upsert", "education_attendance", item.id);
    return item;
  }

  async listAttendance(principal: AuthenticatedPrincipal, sessionId: string) {
    this.access.assertArea(principal);
    const session = await this.psdel.educationSession.findFirst({ where: { id: sessionId, archivedAt: null, ...this.sessionScope(principal) }, select: { id: true } });
    if (!session) throw new NotFoundException("No se encontró la actividad dentro de tus registros autorizados.");
    return this.psdel.educationAttendance.findMany({ where: { sessionId, participant: { archivedAt: null } }, include: { participant: { select: { id: true, fullName: true, gender: true, ...(principal.role === UserRole.administrador || principal.generalAnalysis ? { phone: true, location: true } : {}) } } }, orderBy: { participant: { fullName: "asc" } } });
  }

  async assertEvidenceParent(principal: AuthenticatedPrincipal, entityType: string, entityId: string, write = false): Promise<void> {
    if (entityType === "gag_group") this.access.assertModule(principal, "gag");
    const parent = entityType === "gag_group"
      ? await this.psdel.gagGroup.findFirst({ where: { id: entityId, ...(write ? this.access.scope(principal) : {}) }, select: { id: true } })
      : entityType === "education_session"
        ? await this.psdel.educationSession.findFirst({ where: { id: entityId, archivedAt: null, ...this.sessionScope(principal, write) }, select: { id: true } })
        : null;
    if (!parent) throw new NotFoundException("No se encontró el registro dentro de tus registros autorizados.");
  }
}
