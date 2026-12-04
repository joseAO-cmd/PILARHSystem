import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { ActivityStatus, CatalogType, ParticipationStatus, PersonStatus, UserRole } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import { PrivateEvidenceStorage } from "../../../infrastructure/files/private-evidence-storage.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { RecordAccessPolicy } from "../../auth/record-access.policy.js";
import { AuditLogService } from "../common/audit-log.service.js";
import { activityAccessWhere, isUniqueViolation, opaqueCode, personAccessWhere } from "../common/access-filters.js";
import type { ActivityWriteDto, RegistryListQueryDto } from "../registry.dto.js";

import { groupMemberWhere } from "../common/group-member-filter.js";
import { rosterParticipantGroupSelect, rosterParticipantWhere } from "../common/roster-participant-filter.js";

const activitySelect = {
  id: true, area: true, activityCode: true, projectId: true, rosterGroupId: true, project: { select: { name: true, code: true } },
  rosterGroup: { select: { opinionName: true, recordId: true } },
  activityDate: true, startTime: true, endTime: true, leadTechnician: true, fieldTechnicians: true,
  typeCatalogId: true, type: { select: { name: true } }, component: true, result: true,
  operationalPlanActivity: true, thematicArea: true, topic: true, subtopic: true,
  modalityCatalogId: true, modality: { select: { name: true } }, methodology: true,
  department: true, municipality: true, village: true, hamlet: true, community: true, microbasin: true,
  latitude: true, longitude: true, objective: true, description: true, observations: true, recordingResponsible: true,
  status: true, createdById: true, createdAt: true, updatedAt: true,
  assignments: { select: { userId: true } },
  activityIndicators: { select: { indicatorId: true, indicator: { select: { name: true } } } },
} as const;

@Injectable()
export class ActivitiesService {
  private readonly logger = new Logger(ActivitiesService.name);
  private readonly evidenceStorage = new PrivateEvidenceStorage(process.env.EVIDENCE_STORAGE_PATH, "evidence");

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly accessPolicy: RecordAccessPolicy,
  ) {}

  async filterOptions(principal: AuthenticatedPrincipal) {
    const activities = await this.prisma.activity.findMany({
      where: activityAccessWhere(principal),
      select: { department: true, fieldTechnicians: true },
      distinct: ["department", "fieldTechnicians"],
    });
    const sorted = (values: (string | null)[]) =>
      [...new Set(values.filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, "es"));
    return {
      departments: sorted(activities.map((activity) => activity.department)),
      groups: await this.prisma.localGroup.findMany({
        where: { area: principal.area, ...(principal.role === UserRole.user && principal.area !== "CADE" ? { OR: [{ createdById: principal.id }, { assignments: { some: { userId: principal.id } } }] } : {}) },
        select: { id: true, name: true }, orderBy: { name: "asc" },
      }),
      technicians: sorted(activities.flatMap((activity) => activity.fieldTechnicians)),
    };
  }

  async list(principal: AuthenticatedPrincipal, query: RegistryListQueryDto) {
    const search = query.search.trim();
    const status = query.status === "active" ? ActivityStatus.active : query.status === "inactive" ? ActivityStatus.cancelled : undefined;
    const groupScope = principal.role === UserRole.administrador || principal.area === "CADE" ? {} : { OR: [{ createdById: principal.id }, { assignments: { some: { userId: principal.id } } }] };
    const group = query.groupId ? await this.prisma.localGroup.findFirst({
      where: { id: query.groupId, area: principal.area, ...groupScope },
      select: { id: true, name: true },
    }) : null;
    const where = {
      AND: [activityAccessWhere(principal),
        ...(query.groupId ? [group ? { participations: { some: {
          area: principal.area, status: ParticipationStatus.active,
          ...(principal.role === UserRole.user ? { createdById: principal.id } : {}),
          person: groupMemberWhere(principal, group),
        } } } : { id: { in: [] } }] : []),
        ...(query.projectId ? [{ projectId: query.projectId, area: principal.area }] : []),
        ...(query.activityDate ? [{ activityDate: new Date(`${query.activityDate.slice(0, 10)}T00:00:00.000Z`) }] : []),
        ...(query.department ? [{ department: { equals: query.department, mode: "insensitive" as const } }] : []),
        ...(query.technician ? [{ fieldTechnicians: { has: query.technician } }] : []),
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
          ...data, area: principal.area, projectId: input.projectId, rosterGroupId,
          status: input.status ?? ActivityStatus.draft, createdById: principal.id,
        },
        select: activitySelect,
      });
      if (assignments.length) await tx.activityAssignment.createMany({ data: assignments.map((userId) => ({ activityId: created.id, area: principal.area, userId })) });
      if (indicatorIds.length) await tx.activityIndicator.createMany({ data: indicatorIds.map((indicatorId) => ({ activityId: created.id, area: principal.area, indicatorId })) });
      if (rosterPersonIds.length) await tx.participation.createMany({ data: requestedRosterParticipants!.map((participant) => ({
        area: principal.area, participationCode: opaqueCode("PAR"), activityId: created.id, personId: participant.personId,
        participationDate: new Date(`${input.activityDate.slice(0, 10)}T00:00:00.000Z`), attended: true,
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

  async remove(principal: AuthenticatedPrincipal, id: string) {
    const { area } = principal;
    const where = { AND: [activityAccessWhere(principal), { id, area }] };
    const removedEvidence = await this.prisma.$transaction(async (tx) => {
      const activity = await tx.activity.findFirst({ where, include: { assignments: true } });
      if (!activity) throw new NotFoundException("No se encontró la actividad entre tus registros autorizados.");
      this.assertEditable(principal, activity);

      // Block new evidence links while removing the activity and its attachments.
      await tx.$queryRaw`SELECT id FROM activities WHERE id = ${id}::uuid AND area = ${area}::program_area FOR UPDATE`;
      const evidence = await tx.$queryRaw<{ id: string; storageKey: string | null }[]>`
        DELETE FROM evidences WHERE activity_id = ${id}::uuid AND area = ${area}::program_area
        RETURNING id, storage_key AS "storageKey"
      `;
      const { count } = await tx.activity.deleteMany({ where });
      if (!count) throw new NotFoundException("No se encontró la actividad entre tus registros autorizados.");
      await this.audit.record(tx, principal, "activity", id, "deleted");
      return evidence;
    });
    for (const { id: evidenceId, storageKey } of removedEvidence) {
      if (!storageKey) continue;
      try {
        await this.evidenceStorage.remove(storageKey);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          this.logger.warn(`No se pudo retirar el archivo de la evidencia eliminada ${evidenceId}.`);
        }
      }
    }
  }

  async getAccessibleActivity(principal: AuthenticatedPrincipal, id: string) {
    const activity = await this.prisma.activity.findFirst({ where: { AND: [activityAccessWhere(principal), { id, area: principal.area }] }, include: { assignments: true, project: true } });
    if (!activity) throw new NotFoundException("No se encontró la actividad entre tus registros autorizados.");
    return activity;
  }

  assertReadable(principal: AuthenticatedPrincipal, record: { area: typeof principal.area; createdById: string; assignments: { userId: string }[] }) {
    if (!this.accessPolicy.canRead(principal, { area: record.area, createdById: record.createdById, assignedUserIds: record.assignments.map((assignment) => assignment.userId) })) {
      throw new NotFoundException("No se encontró la actividad entre tus registros autorizados.");
    }
  }

  assertEditable(principal: AuthenticatedPrincipal, record: { area: typeof principal.area; createdById: string; assignments: { userId: string }[] }) {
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
    const group = await this.prisma.rosterGroup.findFirst({ where: { id: groupId, area: principal.area }, select: rosterParticipantGroupSelect });
    if (!group) throw new ConflictException("No se encontró la organización seleccionada en este ámbito.");
    const members = await this.prisma.person.findMany({
      where: { id: { in: uniqueIds }, ...rosterParticipantWhere(principal, group) },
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
