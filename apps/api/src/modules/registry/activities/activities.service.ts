import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ActivityStatus, CatalogType, ParticipationStatus, PersonStatus, RegistryRecordStatus, UserRole } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { RecordAccessPolicy } from "../../auth/record-access.policy.js";
import { AuditLogService } from "../common/audit-log.service.js";
import { activityAccessWhere, isUniqueViolation, opaqueCode, personAccessWhere } from "../common/access-filters.js";
import type { ActivityRosterParticipantDto, ActivityWriteDto, ParticipationUpdateDto, ParticipationWriteDto, RegistryListQueryDto } from "../registry.dto.js";

const activitySelect = {
  id: true, area: true, activityCode: true, projectId: true, rosterGroupId: true, project: { select: { name: true, code: true } },
  activityDate: true, startTime: true, endTime: true, leadTechnician: true, fieldTechnicians: true,
  typeCatalogId: true, type: { select: { name: true } }, component: true, result: true,
  operationalPlanActivity: true, thematicArea: true, topic: true, subtopic: true,
  modalityCatalogId: true, modality: { select: { name: true } }, methodology: true,
  department: true, municipality: true, village: true, hamlet: true, community: true, microbasin: true,
  latitude: true, longitude: true, objective: true, description: true, observations: true, recordingResponsible: true,
  status: true, createdById: true, createdAt: true, updatedAt: true,
  assignments: { select: { userId: true } },
  activityIndicators: { select: { indicatorId: true } },
} as const;

const participationSelect = {
  id: true, area: true, participationCode: true, activityId: true, personId: true,
  participationDate: true, attended: true, signatureRecorded: true, duplicateConfirmed: true,
  duplicateReason: true, status: true, organization: true, jobRole: true, observations: true,
  createdById: true, createdAt: true, updatedAt: true,
  person: { select: { personCode: true, firstNames: true, lastNames: true, nationalId: true, organization: true, jobRole: true } },
} as const;

@Injectable()
export class ActivitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly accessPolicy: RecordAccessPolicy,
  ) {}

  async list(principal: AuthenticatedPrincipal, query: RegistryListQueryDto) {
    const search = query.search.trim();
    const status = query.status === "active" ? ActivityStatus.active : query.status === "inactive" ? ActivityStatus.cancelled : undefined;
    const where = {
      AND: [activityAccessWhere(principal),
        ...(query.projectId ? [{ projectId: query.projectId, area: principal.area }] : []),
        ...(query.activityDate ? [{ activityDate: new Date(`${query.activityDate.slice(0, 10)}T00:00:00.000Z`) }] : []),
        ...(query.department ? [{ department: { equals: query.department, mode: "insensitive" as const } }] : []),
        ...(query.technician ? [{ OR: [
          { leadTechnician: { contains: query.technician, mode: "insensitive" as const } },
          { fieldTechnicians: { has: query.technician } },
        ] }] : []),
        ...(status ? [{ status }] : []),
        ...(search ? [{ OR: [
          { activityCode: { contains: search, mode: "insensitive" as const } },
          { leadTechnician: { contains: search, mode: "insensitive" as const } },
          { topic: { contains: search, mode: "insensitive" as const } },
        ] }] : []),
      ],
    };
    const pageSize = 20;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.activity.findMany({ where, select: activitySelect, orderBy: [{ activityDate: "desc" }, { activityCode: "asc" }], skip: (query.page - 1) * pageSize, take: pageSize }),
      this.prisma.activity.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize };
  }

  async get(principal: AuthenticatedPrincipal, id: string) {
    const activity = await this.prisma.activity.findFirst({ where: { AND: [activityAccessWhere(principal), { id, area: principal.area }] }, select: activitySelect });
    if (!activity) throw new NotFoundException("No se encontró la actividad entre tus registros autorizados.");
    this.assertReadable(principal, activity);
    return activity;
  }

  async create(principal: AuthenticatedPrincipal, input: ActivityWriteDto) {
    this.validateTimes(input.startTime, input.endTime);
    await this.validateProject(principal, input.projectId);
    await this.validateCatalog(principal, input.typeCatalogId, CatalogType.activity_type);
    await this.validateCatalog(principal, input.modalityCatalogId, CatalogType.modality);
    const assignments = await this.validateAssignments(principal, input.assignedUserIds);
    const indicatorIds = await this.validateIndicators(principal, input.indicatorIds, input.projectId);
    const rosterGroupId = await this.validateRosterGroup(principal, input.rosterGroupId);
    const requestedRosterParticipants: Array<{ personId: string; observations?: string; signatureRecorded?: boolean }> | undefined = input.rosterParticipants ?? input.rosterPersonIds?.map((personId) => ({ personId, signatureRecorded: false }));
    if (principal.area === "CADE" && (!rosterGroupId || !requestedRosterParticipants?.length)) throw new ConflictException("Selecciona una organización y al menos una persona antes de registrar la actividad.");
    const rosterPersonIds = principal.area === "CADE"
      ? await this.validateRosterPeople(principal, rosterGroupId, requestedRosterParticipants?.map((participant) => participant.personId))
      : [];
    const data = this.activityData({ ...input, recordingResponsible: input.recordingResponsible?.trim() || principal.email });
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.activity.create({
        data: {
          ...data, area: principal.area, activityCode: opaqueCode("ACT"), projectId: input.projectId, rosterGroupId,
          status: input.status ?? ActivityStatus.draft, createdById: principal.id,
        },
        select: activitySelect,
      });
      if (assignments.length) await tx.activityAssignment.createMany({ data: assignments.map((userId) => ({ activityId: created.id, area: principal.area, userId })) });
      if (indicatorIds.length) await tx.activityIndicator.createMany({ data: indicatorIds.map((indicatorId) => ({ activityId: created.id, area: principal.area, indicatorId })) });
      if (rosterPersonIds.length) await tx.participation.createMany({ data: requestedRosterParticipants!.map((participant) => ({
        area: principal.area, participationCode: opaqueCode("PAR"), activityId: created.id, personId: participant.personId,
        participationDate: new Date(`${input.activityDate.slice(0, 10)}T00:00:00.000Z`), attended: false,
        signatureRecorded: participant.signatureRecorded ?? true, observations: participant.observations?.trim() || null,
        status: ParticipationStatus.active, createdById: principal.id,
      })) });
      const activity = await tx.activity.findUniqueOrThrow({ where: { id: created.id }, select: activitySelect });
      await this.audit.record(tx, principal, "activity", activity.id, "created", [...Object.keys(data), "projectId", "status", ...(rosterPersonIds.length ? ["rosterParticipants"] : [])]);
      return activity;
    }).catch((error: unknown) => {
      if (isUniqueViolation(error)) throw new ConflictException("No se pudo generar un código de actividad único. Vuelve a guardar el borrador.");
      throw error;
    });
  }

  async update(principal: AuthenticatedPrincipal, id: string, input: ActivityWriteDto) {
    const current = await this.prisma.activity.findFirst({ where: { AND: [activityAccessWhere(principal), { id, area: principal.area }] }, include: { assignments: true, project: true } });
    if (!current) throw new NotFoundException("No se encontró la actividad entre tus registros autorizados.");
    this.assertEditable(principal, current);
    if (current.status === ActivityStatus.cancelled) throw new ForbiddenException("Una actividad anulada conserva su historial y no puede editarse.");
    if (current.project.status !== "active") throw new ForbiddenException("No se puede editar una actividad cuyo proyecto está cerrado.");
    this.validateTimes(input.startTime, input.endTime);
    await this.validateProject(principal, input.projectId);
    await this.validateCatalog(principal, input.typeCatalogId, CatalogType.activity_type, current.typeCatalogId);
    await this.validateCatalog(principal, input.modalityCatalogId, CatalogType.modality, current.modalityCatalogId);
    const assignments = input.assignedUserIds === undefined ? undefined : await this.validateAssignments(principal, input.assignedUserIds);
    const indicatorIds = input.indicatorIds === undefined ? undefined : await this.validateIndicators(principal, input.indicatorIds, input.projectId);
    const rosterGroupId = input.rosterGroupId === undefined ? undefined : await this.validateRosterGroup(principal, input.rosterGroupId, current.rosterGroupId);
    const data = this.activityData(input);
    return this.prisma.$transaction(async (tx) => {
      await tx.activity.update({ where: { id, area: principal.area }, data: { ...data, projectId: input.projectId, ...(rosterGroupId === undefined ? {} : { rosterGroupId }), updatedById: principal.id } });
      if (assignments) {
        await tx.activityAssignment.deleteMany({ where: { activityId: id, area: principal.area } });
        if (assignments.length) await tx.activityAssignment.createMany({ data: assignments.map((userId) => ({ activityId: id, area: principal.area, userId })) });
      }
      if (indicatorIds) {
        await tx.activityIndicator.deleteMany({ where: { activityId: id, area: principal.area } });
        if (indicatorIds.length) await tx.activityIndicator.createMany({ data: indicatorIds.map((indicatorId) => ({ activityId: id, area: principal.area, indicatorId })) });
      }
      await this.audit.record(tx, principal, "activity", id, "updated", [...Object.keys(data), "projectId", ...(rosterGroupId === undefined ? [] : ["rosterGroupId"]), ...(assignments ? ["assignments"] : []), ...(indicatorIds ? ["indicators"] : [])]);
      return tx.activity.findUniqueOrThrow({ where: { id }, select: activitySelect });
    });
  }

  async setStatus(principal: AuthenticatedPrincipal, id: string, status: ActivityStatus) {
    const current = await this.prisma.activity.findFirst({ where: { AND: [activityAccessWhere(principal), { id, area: principal.area }] }, include: { assignments: true, project: true } });
    if (!current) throw new NotFoundException("No se encontró la actividad entre tus registros autorizados.");
    this.assertEditable(principal, current);
    if (current.status === ActivityStatus.cancelled) throw new ForbiddenException("Una actividad anulada no se puede reactivar.");
    if (status === ActivityStatus.active && current.project.status !== "active") throw new ConflictException("No se puede publicar una actividad de un proyecto cerrado.");
    return this.prisma.$transaction(async (tx) => {
      const activity = await tx.activity.update({ where: { id, area: principal.area }, data: { status, updatedById: principal.id }, select: activitySelect });
      await this.audit.record(tx, principal, "activity", id, status === ActivityStatus.cancelled ? "cancelled" : status === ActivityStatus.active ? "published" : "saved_as_draft", ["status"]);
      return activity;
    });
  }

  async listParticipations(principal: AuthenticatedPrincipal, activityId: string) {
    const activity = await this.getAccessibleActivity(principal, activityId);
    this.assertReadable(principal, activity);
    return this.prisma.participation.findMany({
      where: { activityId, area: principal.area },
      select: participationSelect,
      orderBy: [{ createdAt: "asc" }],
    });
  }

  async createParticipation(principal: AuthenticatedPrincipal, activityId: string, input: ParticipationWriteDto) {
    const activity = await this.getAccessibleActivity(principal, activityId);
    this.assertEditable(principal, activity);
    if (activity.status === ActivityStatus.cancelled) throw new ConflictException("No se pueden agregar participantes a una actividad anulada.");
    const person = await this.prisma.person.findFirst({
      where: { AND: [personAccessWhere(principal), { id: input.personId, area: principal.area, status: PersonStatus.active }] },
      select: { id: true, personCode: true, organization: true, jobRole: true },
    });
    if (!person) throw new NotFoundException("No se encontró la persona entre tus registros autorizados.");
    if (input.participationDate.slice(0, 10) !== activity.activityDate.toISOString().slice(0, 10)) {
      throw new ConflictException("La fecha de participación debe coincidir con la fecha de la actividad.");
    }
    if (input.duplicateConfirmed && principal.role !== UserRole.administrador) throw new ForbiddenException("Sólo un administrador puede autorizar duplicados.");
    if (input.duplicateConfirmed && !input.duplicateReason?.trim()) throw new ConflictException("Indica el motivo para confirmar esta participación duplicada.");
    try {
      return await this.prisma.$transaction(async (tx) => {
        const participation = await tx.participation.create({
          data: {
            area: principal.area, participationCode: opaqueCode("PAR"), activityId, personId: person.id,
            participationDate: new Date(`${input.participationDate.slice(0, 10)}T00:00:00.000Z`),
            attended: input.attended ?? true, signatureRecorded: input.signatureRecorded ?? false,
            duplicateConfirmed: input.duplicateConfirmed ?? false, duplicateReason: input.duplicateReason || null,
            organization: input.organization || person.organization, jobRole: input.jobRole || person.jobRole,
            observations: input.observations || null, createdById: principal.id,
          },
          select: participationSelect,
        });
        await this.audit.record(tx, principal, "participation", participation.id, "created", ["personId", "participationDate", "attended", "signatureRecorded", "duplicateConfirmed"]);
        return participation;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException("Esta persona ya está registrada en la actividad. Solicita al administrador confirmar un duplicado si corresponde.");
      throw error;
    }
  }

  async createRosterParticipations(principal: AuthenticatedPrincipal, activityId: string, participants: ActivityRosterParticipantDto[]) {
    const activity = await this.getAccessibleActivity(principal, activityId);
    this.assertEditable(principal, activity);
    if (activity.status === ActivityStatus.cancelled) throw new ConflictException("No se pueden agregar participantes a una actividad anulada.");
    if (principal.area !== "CADE" || !activity.rosterGroupId) throw new ConflictException("Esta actividad no tiene un grupo del padrón asociado.");
    if (!participants.length) throw new ConflictException("Selecciona al menos una persona de la lista.");
    const ids = participants.map((participant) => participant.personId);
    if (new Set(ids).size !== ids.length) throw new ConflictException("La lista contiene personas repetidas.");
    const memberships = await this.prisma.rosterMembership.findMany({
      where: { area: principal.area, rosterGroupId: activity.rosterGroupId, personId: { in: ids } },
      select: { personId: true, person: { select: { organization: true, jobRole: true } } },
    });
    if (memberships.length !== ids.length) throw new ConflictException("Una o más personas no pertenecen al grupo autorizado de esta actividad.");
    const existing = await this.prisma.participation.findMany({ where: { area: principal.area, activityId, status: ParticipationStatus.active, personId: { in: ids } }, select: { personId: true } });
    if (existing.length) throw new ConflictException("Una o más personas ya están registradas en esta actividad. Selecciona sólo integrantes sin participación activa.");
    const membershipByPerson = new Map(memberships.map((membership) => [membership.personId, membership.person]));
    return this.prisma.$transaction(async (tx) => {
      const created = [];
      for (const input of participants) {
        const person = membershipByPerson.get(input.personId)!;
        const item = await tx.participation.create({ data: {
          area: principal.area, participationCode: opaqueCode("PAR"), activityId, personId: input.personId,
          participationDate: activity.activityDate, attended: false, signatureRecorded: input.signatureRecorded ?? true,
          organization: person.organization, jobRole: person.jobRole, observations: input.observations?.trim() || null,
          createdById: principal.id,
        }, select: participationSelect });
        await this.audit.record(tx, principal, "participation", item.id, "created_from_roster", ["personId", "participationDate", "signatureRecorded", "observations"]);
        created.push(item);
      }
      return created;
    });
  }

  async updateParticipation(principal: AuthenticatedPrincipal, activityId: string, participationId: string, input: ParticipationUpdateDto) {
    const activity = await this.getAccessibleActivity(principal, activityId);
    this.assertEditable(principal, activity);
    const current = await this.prisma.participation.findFirst({ where: { id: participationId, activityId, area: principal.area, status: ParticipationStatus.active } });
    if (!current) throw new NotFoundException("No se encontró la participación activa en esta actividad.");
    if (input.participationDate && input.participationDate.slice(0, 10) !== activity.activityDate.toISOString().slice(0, 10)) {
      throw new ConflictException("La fecha de participación debe coincidir con la fecha de la actividad.");
    }
    const fields = Object.keys(input);
    const data = {
      ...(input.participationDate ? { participationDate: new Date(`${input.participationDate.slice(0, 10)}T00:00:00.000Z`) } : {}),
      ...(input.attended === undefined ? {} : { attended: input.attended }),
      ...(input.signatureRecorded === undefined ? {} : { signatureRecorded: input.signatureRecorded }),
      ...(input.organization === undefined ? {} : { organization: input.organization || null }),
      ...(input.jobRole === undefined ? {} : { jobRole: input.jobRole || null }),
      ...(input.observations === undefined ? {} : { observations: input.observations || null }),
    };
    return this.prisma.$transaction(async (tx) => {
      const participation = await tx.participation.update({ where: { id: participationId, area: principal.area, activityId }, data, select: participationSelect });
      await this.audit.record(tx, principal, "participation", participationId, "updated", fields);
      return participation;
    });
  }

  async setParticipationStatus(principal: AuthenticatedPrincipal, activityId: string, participationId: string, status: ParticipationStatus) {
    const activity = await this.getAccessibleActivity(principal, activityId);
    this.assertEditable(principal, activity);
    const current = await this.prisma.participation.findFirst({ where: { id: participationId, activityId, area: principal.area } });
    if (!current) throw new NotFoundException("No se encontró la participación en esta actividad.");
    if (current.status === ParticipationStatus.cancelled && status === ParticipationStatus.active) throw new ForbiddenException("Una participación anulada conserva el historial y no se puede reactivar.");
    return this.prisma.$transaction(async (tx) => {
      const participation = await tx.participation.update({ where: { id: participationId, area: principal.area, activityId }, data: { status }, select: participationSelect });
      await this.audit.record(tx, principal, "participation", participationId, status === ParticipationStatus.cancelled ? "cancelled" : "reactivated", ["status"]);
      return participation;
    });
  }

  private async getAccessibleActivity(principal: AuthenticatedPrincipal, id: string) {
    const activity = await this.prisma.activity.findFirst({ where: { AND: [activityAccessWhere(principal), { id, area: principal.area }] }, include: { assignments: true, project: true } });
    if (!activity) throw new NotFoundException("No se encontró la actividad entre tus registros autorizados.");
    return activity;
  }

  private assertReadable(principal: AuthenticatedPrincipal, record: { area: typeof principal.area; createdById: string; assignments: { userId: string }[] }) {
    if (!this.accessPolicy.canRead(principal, { area: record.area, createdById: record.createdById, assignedUserIds: record.assignments.map((assignment) => assignment.userId) })) {
      throw new NotFoundException("No se encontró la actividad entre tus registros autorizados.");
    }
  }

  private assertEditable(principal: AuthenticatedPrincipal, record: { area: typeof principal.area; createdById: string; assignments: { userId: string }[] }) {
    if (!this.accessPolicy.canEdit(principal, { area: record.area, createdById: record.createdById, assignedUserIds: record.assignments.map((assignment) => assignment.userId) })) {
      throw new NotFoundException("No se encontró la actividad entre tus registros autorizados.");
    }
  }

  private async validateProject(principal: AuthenticatedPrincipal, projectId: string) {
    const project = await this.prisma.project.findFirst({ where: { id: projectId, area: principal.area, status: "active" }, select: { id: true } });
    if (!project) throw new NotFoundException("Selecciona un proyecto activo de tu ámbito.");
  }

  private async validateCatalog(principal: AuthenticatedPrincipal, id: string | undefined, type: CatalogType, currentId?: string | null) {
    if (!id) return;
    const item = await this.prisma.catalogItem.findFirst({ where: { id, area: principal.area, type, ...(id === currentId ? {} : { isActive: true }) }, select: { id: true } });
    if (!item) throw new ConflictException("La opción seleccionada no está disponible en tu ámbito.");
  }

  private async validateAssignments(principal: AuthenticatedPrincipal, ids?: string[]) {
    const uniqueIds = [...new Set(ids ?? [])];
    if (!uniqueIds.length) return uniqueIds;
    if (principal.role !== UserRole.administrador) throw new ForbiddenException("Sólo un administrador puede asignar actividades a otras cuentas.");
    const users = await this.prisma.user.findMany({ where: { id: { in: uniqueIds }, area: principal.area, role: UserRole.user, isActive: true }, select: { id: true } });
    if (users.length !== uniqueIds.length) throw new ConflictException("Una o más cuentas asignadas no están habilitadas en tu ámbito.");
    return uniqueIds;
  }

  private async validateIndicators(principal: AuthenticatedPrincipal, ids: string[] | undefined, projectId: string) {
    const uniqueIds = [...new Set(ids ?? [])];
    if (!uniqueIds.length) return uniqueIds;
    const indicators = await this.prisma.indicator.findMany({
      where: { id: { in: uniqueIds }, area: principal.area, isActive: true, OR: [{ projectId: null }, { projectId }] },
      select: { id: true },
    });
    if (indicators.length !== uniqueIds.length) throw new ConflictException("Uno o más indicadores no están activos o no corresponden al proyecto.");
    return uniqueIds;
  }

  private async validateRosterGroup(principal: AuthenticatedPrincipal, id?: string | null, currentId?: string | null) {
    if (!id) return null;
    if (id === currentId) return id;
    if (principal.area !== "CADE") throw new ForbiddenException("El padrón de CADE sólo está disponible dentro del ámbito CADE.");
    const group = await this.prisma.rosterGroup.findFirst({ where: { id, area: principal.area }, select: { id: true } });
    if (!group) throw new ConflictException("El grupo de padrón seleccionado no pertenece a este ámbito.");
    return group.id;
  }

  private async validateRosterPeople(principal: AuthenticatedPrincipal, groupId: string | null, personIds?: string[]) {
    const uniqueIds = [...new Set(personIds ?? [])];
    if (!uniqueIds.length) return uniqueIds;
    if (principal.area !== "CADE") throw new ForbiddenException("El padrón de CADE sólo está disponible dentro del ámbito CADE.");
    if (!groupId) throw new ConflictException("Selecciona el grupo del padrón antes de agregar a sus integrantes.");
    const group = await this.prisma.rosterGroup.findFirst({ where: { id: groupId, area: principal.area }, select: { recordId: true, opinionName: true } });
    if (!group) throw new ConflictException("No se encontró la organización seleccionada en este ámbito.");
    const organizationName = group.opinionName?.trim() || group.recordId.trim();
    const members = await this.prisma.person.findMany({
      where: { id: { in: uniqueIds }, area: principal.area, status: PersonStatus.active, OR: [
        { importedMembership: { is: { rosterGroupId: groupId } } },
        { manualMembership: { is: { rosterGroupId: groupId, status: RegistryRecordStatus.active } } },
        { organization: { equals: organizationName, mode: "insensitive" }, createdById: principal.id },
      ] },
      select: { id: true },
    });
    if (members.length !== uniqueIds.length) throw new ConflictException("Una o más personas ya no pertenecen al grupo seleccionado o no están activas. Actualiza la lista e inténtalo otra vez.");
    return uniqueIds;
  }

  private activityData(input: ActivityWriteDto) {
    const { assignedUserIds: _assignments, indicatorIds: _indicators, rosterGroupId: _rosterGroup, rosterPersonIds: _rosterPeople, rosterParticipants: _rosterParticipants, status: _status, projectId: _projectId, activityDate, ...fields } = input;
    return {
      ...fields,
      activityDate: new Date(`${activityDate.slice(0, 10)}T00:00:00.000Z`),
      startTime: fields.startTime || null,
      endTime: fields.endTime || null,
      fieldTechnicians: (fields.fieldTechnicians ?? []).map((name) => name.trim()).filter(Boolean),
      typeCatalogId: fields.typeCatalogId || null,
      component: fields.component || null,
      result: fields.result || null,
      operationalPlanActivity: fields.operationalPlanActivity || null,
      thematicArea: fields.thematicArea || null,
      topic: fields.topic || null,
      subtopic: fields.subtopic || null,
      modalityCatalogId: fields.modalityCatalogId || null,
      methodology: fields.methodology || null,
      department: fields.department || null,
      municipality: fields.municipality || null,
      village: fields.village || null,
      hamlet: fields.hamlet || null,
      community: fields.community || null,
      microbasin: fields.microbasin || null,
      latitude: fields.latitude ?? null,
      longitude: fields.longitude ?? null,
      objective: fields.objective || null,
      description: fields.description || null,
      observations: fields.observations || null,
    };
  }

  private validateTimes(start?: string, end?: string) {
    if (start && end && end <= start) throw new ConflictException("La hora de finalización debe ser posterior a la hora de inicio.");
  }
}
