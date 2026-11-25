import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ActivityStatus, ParticipationStatus, PersonStatus, UserRole } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { AuditLogService } from "../common/audit-log.service.js";
import { isUniqueViolation, opaqueCode, personAccessWhere } from "../common/access-filters.js";
import { rosterParticipantGroupSelect, rosterParticipantWhere } from "../common/roster-participant-filter.js";
import type { ActivityRosterParticipantDto, ParticipationUpdateDto, ParticipationWriteDto } from "../registry.dto.js";
import { ActivitiesService } from "./activities.service.js";

const participationSelect = {
  id: true, area: true, participationCode: true, activityId: true, personId: true,
  participationDate: true, attended: true, signatureRecorded: true, duplicateConfirmed: true,
  duplicateReason: true, status: true, organization: true, jobRole: true, observations: true,
  createdById: true, createdAt: true, updatedAt: true,
  person: { select: { personCode: true, firstNames: true, lastNames: true, nationalId: true, organization: true, jobRole: true, birthDate: true, importedMembership: { select: { id: true } }, sex: { select: { name: true } } } },
} as const;

@Injectable()
export class ActivityParticipationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly activities: ActivitiesService,
  ) {}

  async listParticipations(principal: AuthenticatedPrincipal, activityId: string) {
    const activity = await this.activities.getAccessibleActivity(principal, activityId);
    this.activities.assertReadable(principal, activity);
    const participations = await this.prisma.participation.findMany({
      where: { activityId, area: principal.area },
      select: participationSelect,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    return participations.sort((a, b) =>
      a.person.firstNames.localeCompare(b.person.firstNames, "es-HN")
      || a.person.lastNames.localeCompare(b.person.lastNames, "es-HN"));
  }

  async createParticipation(principal: AuthenticatedPrincipal, activityId: string, input: ParticipationWriteDto) {
    const activity = await this.activities.getAccessibleActivity(principal, activityId);
    this.activities.assertEditable(principal, activity);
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
    const activity = await this.activities.getAccessibleActivity(principal, activityId);
    this.activities.assertEditable(principal, activity);
    if (activity.status === ActivityStatus.cancelled) throw new ConflictException("No se pueden agregar participantes a una actividad anulada.");
    if (principal.area !== "CADE" || !activity.rosterGroupId) throw new ConflictException("Esta actividad no tiene un grupo del padrón asociado.");
    if (!participants.length) throw new ConflictException("Selecciona al menos una persona de la lista.");
    const ids = participants.map((participant) => participant.personId);
    if (new Set(ids).size !== ids.length) throw new ConflictException("La lista contiene personas repetidas.");
    const group = await this.prisma.rosterGroup.findFirst({
      where: { id: activity.rosterGroupId, area: principal.area },
      select: rosterParticipantGroupSelect,
    });
    if (!group) throw new ConflictException("No se encontró la organización seleccionada en este ámbito.");
    const people = await this.prisma.person.findMany({
      where: {
        id: { in: ids }, area: principal.area, status: PersonStatus.active,
        OR: [
          rosterParticipantWhere(principal, group),
          { createdById: principal.id, importedMembership: { is: null } },
        ],
      },
      select: { id: true, organization: true, jobRole: true },
    });
    if (people.length !== ids.length) throw new ConflictException("Hay personas fuera del padrón que no puedes agregar a esta lista.");
    const existing = await this.prisma.participation.findMany({ where: { area: principal.area, activityId, status: ParticipationStatus.active, personId: { in: ids } }, select: { personId: true } });
    if (existing.length) throw new ConflictException("Una o más personas ya están registradas en esta actividad. Selecciona sólo integrantes sin participación activa.");
    const peopleById = new Map(people.map((person) => [person.id, person]));
    return this.prisma.$transaction(async (tx) => {
      const created = [];
      for (const input of participants) {
        const person = peopleById.get(input.personId)!;
        const item = await tx.participation.create({ data: {
          area: principal.area, participationCode: opaqueCode("PAR"), activityId, personId: input.personId,
          participationDate: activity.activityDate, attended: true, signatureRecorded: input.signatureRecorded ?? true,
          organization: person.organization, jobRole: person.jobRole, observations: input.observations?.trim() || null,
          createdById: principal.id,
        }, select: participationSelect });
        await this.audit.record(tx, principal, "participation", item.id, "created_from_roster", ["personId", "participationDate", "attended", "signatureRecorded", "observations"]);
        created.push(item);
      }
      return created;
    });
  }

  async updateParticipation(principal: AuthenticatedPrincipal, activityId: string, participationId: string, input: ParticipationUpdateDto) {
    const activity = await this.activities.getAccessibleActivity(principal, activityId);
    this.activities.assertEditable(principal, activity);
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
    const activity = await this.activities.getAccessibleActivity(principal, activityId);
    this.activities.assertEditable(principal, activity);
    const current = await this.prisma.participation.findFirst({ where: { id: participationId, activityId, area: principal.area } });
    if (!current) throw new NotFoundException("No se encontró la participación en esta actividad.");
    if (current.status === ParticipationStatus.cancelled && status === ParticipationStatus.active) throw new ForbiddenException("Una participación anulada conserva el historial y no se puede reactivar.");
    return this.prisma.$transaction(async (tx) => {
      const participation = await tx.participation.update({ where: { id: participationId, area: principal.area, activityId }, data: { status }, select: participationSelect });
      await this.audit.record(tx, principal, "participation", participationId, status === ParticipationStatus.cancelled ? "cancelled" : "reactivated", ["status"]);
      return participation;
    });
  }
}
