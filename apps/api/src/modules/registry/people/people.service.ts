import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ActivityStatus, CatalogType, ParticipationStatus, PersonStatus, Prisma, UserRole } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import { csvCell } from "../../../infrastructure/files/csv.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { AuditLogService } from "../common/audit-log.service.js";
import { activityAccessWhere, isUniqueViolation, personAccessWhere } from "../common/access-filters.js";
import { ageAtToday } from "../common/age-at-today.js";
import type { PeopleListQueryDto, PersonWriteDto } from "../registry.dto.js";
import { RecordAccessPolicy } from "../../auth/record-access.policy.js";

const personSelect = {
  id: true, area: true, personCode: true, firstNames: true, lastNames: true, nationalId: true,
  sexCatalogId: true, sex: { select: { name: true } }, birthDate: true, ethnicGroup: true,
  disability: true, phone: true, email: true, department: true, municipality: true,
  village: true, hamlet: true, community: true, organization: true, jobRole: true,
  status: true, observations: true, createdById: true, createdAt: true, updatedAt: true,
  assignments: { select: { userId: true } },
} as const;

type RankedPerson = { firstNames: string; lastNames: string; id: string; _count: { participations: number } };

function comparePeople(a: RankedPerson, b: RankedPerson) {
  return b._count.participations - a._count.participations
    || a.firstNames.localeCompare(b.firstNames, "es-HN")
    || a.lastNames.localeCompare(b.lastNames, "es-HN")
    || a.id.localeCompare(b.id);
}

@Injectable()
export class PeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly accessPolicy: RecordAccessPolicy,
  ) {}

  async organizations(principal: AuthenticatedPrincipal) {
    const rows = await this.prisma.person.findMany({
      where: { AND: [personAccessWhere(principal), { organization: { not: null } }] },
      select: { organization: true },
      distinct: ["organization"],
      orderBy: { organization: "asc" },
    });
    return rows.flatMap(({ organization }) => organization ? [organization] : []);
  }

  private peopleWhere(principal: AuthenticatedPrincipal, query: PeopleListQueryDto): Prisma.PersonWhereInput {
    const search = query.search.trim();
    if (query.nationalId && !/^\d{4}/.test(query.nationalId)) {
      throw new BadRequestException("Ingresa al menos los primeros cuatro dígitos del DNI.");
    }
    return {
      AND: [personAccessWhere(principal),
        ...(query.status === "all" ? [] : [{ status: query.status === "active" ? PersonStatus.active : PersonStatus.inactive }]),
        ...(query.nationalId ? [{ nationalId: { startsWith: query.nationalId } }] : []),
        ...(query.registrationType === "old" ? [{ importedMembership: { isNot: null } }] : query.registrationType === "new" ? [{ importedMembership: { is: null } }] : []),
        ...(query.organization ? [{ organization: { equals: query.organization, mode: "insensitive" as const } }] : []),
        ...(search ? [{ OR: [
          { firstNames: { contains: search, mode: "insensitive" as const } },
          { lastNames: { contains: search, mode: "insensitive" as const } },
          { nationalId: { contains: search, mode: "insensitive" as const } },
        ] }] : []),
      ],
    };
  }

  private async searchPeople(principal: AuthenticatedPrincipal, query: PeopleListQueryDto, pagination?: { skip: number; take: number }) {
    const baseWhere = this.peopleWhere(principal, query);
    const participations = { area: principal.area, status: ParticipationStatus.active, activity: activityAccessWhere(principal) };
    const { participationCount } = query;
    return this.prisma.$transaction(async (tx) => {
      const where: Prisma.PersonWhereInput = { ...baseWhere };
      if (participationCount === 0) {
        where.participations = { none: participations };
      } else if (participationCount !== undefined) {
        const matches = await tx.participation.groupBy({
          by: ["personId"],
          where: { ...participations, person: baseWhere },
          having: { personId: { _count: { equals: participationCount } } },
        });
        where.id = { in: matches.map(({ personId }) => personId) };
      }
      const rankingSelect = { id: true, firstNames: true, lastNames: true, _count: { select: { participations: { where: participations } } } } as const;
      // Prisma's relation orderBy counts all participations. Rank by the filtered count shown in the list.
      const ranking = pagination ? await tx.person.findMany({ where, select: rankingSelect }) : null;
      const pageIds = ranking && pagination
        ? ranking.sort(comparePeople).slice(pagination.skip, pagination.skip + pagination.take).map(({ id }) => id)
        : null;
      const indicatorsByPerson = new Map<string, Map<string, string>>();
      if (ranking && pageIds?.length === 0) return { items: [], total: ranking.length, indicatorsByPerson };

      const items = await tx.person.findMany({
        where: pageIds ? { AND: [where, { id: { in: pageIds } }] } : where,
        select: { ...rankingSelect, personCode: true, nationalId: true, organization: true, status: true, createdById: true, assignments: { select: { userId: true } }, importedMembership: { select: { id: true } }, createdAt: true, birthDate: true, sex: { select: { name: true } } },
      });
      if (pageIds) {
        const attendedActivities = await tx.participation.findMany({
          where: {
            ...participations,
            personId: { in: pageIds },
            attended: true,
            activity: { ...participations.activity, status: ActivityStatus.active, activityIndicators: { some: {} } },
          },
          distinct: ["personId", "activityId"],
          select: {
            personId: true,
            activity: { select: { activityIndicators: { select: { indicator: { select: { id: true, name: true } } } } } },
          },
        });
        for (const { personId, activity } of attendedActivities) {
          const indicators = indicatorsByPerson.get(personId) ?? new Map<string, string>();
          for (const { indicator } of activity.activityIndicators) indicators.set(indicator.id, indicator.name);
          indicatorsByPerson.set(personId, indicators);
        }
      }
      items.sort(comparePeople);
      const total = ranking?.length ?? items.length;
      return { items, total, indicatorsByPerson };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async list(principal: AuthenticatedPrincipal, query: PeopleListQueryDto) {
    const pageSize = 20;
    const { items, total, indicatorsByPerson } = await this.searchPeople(principal, query, { skip: (query.page - 1) * pageSize, take: pageSize });
    return {
      items: items.map(({ importedMembership, ...person }) => ({
        ...person,
        registrationType: importedMembership ? "old" : "new",
        indicatorNames: [...(indicatorsByPerson.get(person.id)?.values() ?? [])].sort((a, b) => a.localeCompare(b, "es-HN")),
      })),
      total,
      page: query.page,
      pageSize,
    };
  }

  async exportCsv(principal: AuthenticatedPrincipal, query: PeopleListQueryDto) {
    const { items } = await this.searchPeople(principal, query);
    const rows = items.map((person) => [
      `${person.firstNames} ${person.lastNames}`, person.nationalId, person.sex?.name,
      ageAtToday(person.birthDate), person.organization, person._count.participations,
      person.status === PersonStatus.active ? "Activa" : "Inactiva",
    ]);
    return [["Nombre", "Documento", "Sexo", "Edad", "Organización", "Participaciones", "Estado"], ...rows]
      .map((row) => row.map(csvCell).join(",")).join("\r\n");
  }

  async get(principal: AuthenticatedPrincipal, id: string) {
    const person = await this.prisma.person.findFirst({ where: { AND: [personAccessWhere(principal), { id, area: principal.area }] }, select: personSelect });
    if (!person) throw new NotFoundException("No se encontró la persona entre tus registros autorizados.");
    const scoped = { area: person.area, createdById: person.createdById, assignedUserIds: person.assignments.map((assignment) => assignment.userId) };
    if (principal.area !== "CADE" && !this.accessPolicy.canRead(principal, scoped)) throw new NotFoundException("No se encontró la persona entre tus registros autorizados.");
    const participations = await this.prisma.participation.findMany({
      where: { area: principal.area, personId: person.id, status: "active", activity: activityAccessWhere(principal) },
      select: { id: true, participationDate: true, attended: true, organization: true, activity: { select: { id: true, activityCode: true, activityDate: true, project: { select: { name: true } } } } },
      orderBy: [{ participationDate: "desc" }, { participationCode: "asc" }], take: 25,
    });
    return { ...person, participations };
  }

  async create(principal: AuthenticatedPrincipal, input: PersonWriteDto) {
    await this.validateSexCatalog(principal, input.sexCatalogId);
    this.validateBirthDate(input.birthDate);
    const assignedUserIds = await this.validateAssignments(principal, input.assignedUserIds);
    const data = this.personData(input);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const person = await tx.person.create({
          data: { ...data, area: principal.area, createdById: principal.id },
          select: personSelect,
        });
        if (assignedUserIds.length) await tx.personAssignment.createMany({ data: assignedUserIds.map((userId) => ({ area: principal.area, personId: person.id, userId })) });
        await this.audit.record(tx, principal, "person", person.id, "created", Object.keys(data));
        return person;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException("Ya existe una persona con ese documento en tu ámbito. Busca la ficha antes de crear otra.");
      throw error;
    }
  }

  async update(principal: AuthenticatedPrincipal, id: string, input: PersonWriteDto) {
    const current = await this.prisma.person.findFirst({ where: { AND: [personAccessWhere(principal), { id, area: principal.area }] }, include: { assignments: true } });
    if (!current) throw new NotFoundException("No se encontró la persona entre tus registros autorizados.");
    const scoped = { area: current.area, createdById: current.createdById, assignedUserIds: current.assignments.map((assignment) => assignment.userId) };
    if (!this.accessPolicy.canEdit(principal, scoped)) throw new NotFoundException("No se encontró la persona entre tus registros autorizados.");
    await this.validateSexCatalog(principal, input.sexCatalogId, current.sexCatalogId);
    this.validateBirthDate(input.birthDate);
    const assignedUserIds = input.assignedUserIds === undefined ? undefined : await this.validateAssignments(principal, input.assignedUserIds);
    const data = this.personData(input);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.person.update({ where: { id, area: principal.area }, data: { ...data, updatedById: principal.id } });
        if (assignedUserIds) {
          await tx.personAssignment.deleteMany({ where: { area: principal.area, personId: id } });
          if (assignedUserIds.length) await tx.personAssignment.createMany({ data: assignedUserIds.map((userId) => ({ area: principal.area, personId: id, userId })) });
        }
        await this.audit.record(tx, principal, "person", id, "updated", [...Object.keys(data), ...(assignedUserIds ? ["assignments"] : [])]);
        return tx.person.findUniqueOrThrow({ where: { id }, select: personSelect });
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException("Ya existe una persona con ese documento en tu ámbito.");
      throw error;
    }
  }

  async setStatus(principal: AuthenticatedPrincipal, id: string, status: PersonStatus) {
    const current = await this.prisma.person.findFirst({ where: { AND: [personAccessWhere(principal), { id, area: principal.area }] }, include: { assignments: true } });
    if (!current) throw new NotFoundException("No se encontró la persona entre tus registros autorizados.");
    const scoped = { area: current.area, createdById: current.createdById, assignedUserIds: current.assignments.map((assignment) => assignment.userId) };
    if (!this.accessPolicy.canEdit(principal, scoped)) throw new NotFoundException("No se encontró la persona entre tus registros autorizados.");
    return this.prisma.$transaction(async (tx) => {
      const person = await tx.person.update({ where: { id, area: principal.area }, data: { status, updatedById: principal.id }, select: personSelect });
      await this.audit.record(tx, principal, "person", id, status === PersonStatus.active ? "reactivated" : "deactivated", ["status"]);
      return person;
    });
  }

  async remove(principal: AuthenticatedPrincipal, id: string) {
    const { area } = principal;
    if (principal.role === UserRole.administrador_general) {
      throw new NotFoundException("No se encontró la persona entre tus registros autorizados.");
    }
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.person.deleteMany({
        where: {
          id, area,
          ...(principal.role === UserRole.administrador ? {} : {
            OR: [{ createdById: principal.id }, { assignments: { some: { userId: principal.id, area } } }],
          }),
        },
      });
      if (!count) throw new NotFoundException("No se encontró la persona entre tus registros autorizados.");
      await this.audit.record(tx, principal, "person", id, "deleted");
    });
  }

  private personData(input: PersonWriteDto) {
    const { assignedUserIds: _assignments, ...person } = input;
    return {
      ...person,
      nationalId: person.nationalId || null,
      sexCatalogId: person.sexCatalogId || null,
      birthDate: person.birthDate ? new Date(`${person.birthDate.slice(0, 10)}T00:00:00.000Z`) : null,
      ethnicGroup: person.ethnicGroup || null,
      disability: person.disability || null,
      phone: person.phone || null,
      email: person.email || null,
      department: person.department || null,
      municipality: person.municipality || null,
      village: person.village || null,
      hamlet: person.hamlet || null,
      community: person.community || null,
      organization: person.organization || null,
      jobRole: person.jobRole || null,
      observations: person.observations || null,
    };
  }

  private async validateSexCatalog(principal: AuthenticatedPrincipal, id?: string, unchangedId?: string | null) {
    if (!id) return;
    const item = await this.prisma.catalogItem.findFirst({ where: { id, area: principal.area, type: CatalogType.sex, ...(id === unchangedId ? {} : { isActive: true }) } });
    if (!item) throw new ConflictException("El sexo seleccionado no está disponible en tu ámbito.");
  }

  private validateBirthDate(value?: string) {
    if (value && value.slice(0, 10) > new Date().toISOString().slice(0, 10)) {
      throw new ConflictException("La fecha de nacimiento no puede estar en el futuro.");
    }
  }

  private async validateAssignments(principal: AuthenticatedPrincipal, ids?: string[]) {
    const uniqueIds = [...new Set(ids ?? [])];
    if (!uniqueIds.length) return uniqueIds;
    if (principal.role !== UserRole.administrador) throw new ForbiddenException("Sólo un administrador puede asignar registros a otras cuentas.");
    const users = await this.prisma.user.findMany({ where: { id: { in: uniqueIds }, area: principal.area, role: UserRole.user, isActive: true }, select: { id: true } });
    if (users.length !== uniqueIds.length) throw new ConflictException("Una o más cuentas asignadas no están habilitadas en tu ámbito.");
    return uniqueIds;
  }
}
