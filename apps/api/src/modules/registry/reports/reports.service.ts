import { ageDateRange } from "../common/age-date-range.js";
import { randomUUID } from "node:crypto";
import { ConflictException, Injectable, PayloadTooLargeException } from "@nestjs/common";
import { csvCell } from "../../../infrastructure/files/csv.js";
import { ActivityStatus, ParticipationStatus, Prisma } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { activityAccessWhere } from "../common/access-filters.js";
import { ageAtToday } from "../common/age-at-today.js";
import type { AnalysisFilterDto, ReportActivitiesQueryDto, ReportQueryDto } from "../registry.dto.js";

function buildReportPersonWhere(filters: AnalysisFilterDto): Prisma.PersonWhereInput {
  return {
    ...(filters.sexCatalogId ? { sexCatalogId: filters.sexCatalogId } : {}),
    ...(filters.organization ? { organization: { contains: filters.organization, mode: "insensitive" as const } } : {}),
    ...(filters.ageGroup ? { birthDate: ageDateRange(filters.ageGroup) } : {}),
    ...(filters.peopleAge === "new" ? { importedMembership: { is: null } } : {}),
    ...(filters.peopleAge === "roster" ? { importedMembership: { isNot: null } } : {}),
  };
}

function buildActivityWhere(principal: AuthenticatedPrincipal, filters: AnalysisFilterDto & { search?: string; activityId?: string }): Prisma.ActivityWhereInput {
  if (filters.startDate && filters.endDate && filters.startDate.slice(0, 10) > filters.endDate.slice(0, 10)) throw new ConflictException("La fecha inicial no puede ser posterior a la fecha final.");
  const start = filters.startDate ? new Date(`${filters.startDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
  const end = filters.endDate ? new Date(`${filters.endDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
  const monthStart = filters.month ? new Date(`${filters.month}-01T00:00:00.000Z`) : undefined;
  const monthEnd = monthStart ? new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1)) : undefined;
  const personWhere = buildReportPersonWhere(filters);
  const hasPersonFilter = Object.keys(personWhere).length > 0;
  return {
    AND: [
      activityAccessWhere(principal),
      { area: principal.area, status: ActivityStatus.active },
      ...(filters.activityId ? [{ id: filters.activityId }] : []),
      ...(filters.projectId ? [{ projectId: filters.projectId }] : []),
      ...(start || end ? [{ activityDate: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } }] : []),
      ...(monthStart && monthEnd ? [{ activityDate: { gte: monthStart, lt: monthEnd } }] : []),
      ...(filters.department ? [{ department: { contains: filters.department, mode: "insensitive" as const } }] : []),
      ...(filters.municipality ? [{ municipality: { contains: filters.municipality, mode: "insensitive" as const } }] : []),
      ...(filters.community ? [{ community: { contains: filters.community, mode: "insensitive" as const } }] : []),
      ...(filters.topic ? [{ topic: { contains: filters.topic, mode: "insensitive" as const } }] : []),
      ...(filters.technician ? [{ OR: [{ leadTechnician: { contains: filters.technician, mode: "insensitive" as const } }, { fieldTechnicians: { has: filters.technician } }] }] : []),
      ...(filters.search ? [{ OR: [{ activityCode: { contains: filters.search, mode: "insensitive" as const } }, { topic: { contains: filters.search, mode: "insensitive" as const } }, { leadTechnician: { contains: filters.search, mode: "insensitive" as const } }, { project: { name: { contains: filters.search, mode: "insensitive" as const } } }] }] : []),
      ...(filters.activityTypeId ? [{ typeCatalogId: filters.activityTypeId }] : []),
      ...(filters.indicatorId ? [{ activityIndicators: { some: { indicatorId: filters.indicatorId } } }] : []),
      ...(hasPersonFilter ? [{ participations: { some: { area: principal.area, status: ParticipationStatus.active, ...(principal.role === "user" ? { createdById: principal.id } : {}), person: personWhere } } }] : []),
    ],
  };
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async monthlyDetails(principal: AuthenticatedPrincipal, filters: ReportActivitiesQueryDto) {
    if (!filters.month) throw new ConflictException("Selecciona el mes del reporte.");
    const where = buildActivityWhere(principal, filters);
    const [activities, groups] = await Promise.all([
      this.prisma.activity.findMany({
        where,
        select: {
          id: true, fieldTechnicians: true, thematicArea: true, topic: true, department: true, municipality: true, community: true,
          participations: {
            where: { area: principal.area, status: ParticipationStatus.active, person: buildReportPersonWhere(filters), ...(principal.role === "user" ? { createdById: principal.id } : {}) },
            select: { organization: true, personId: true, person: { select: { organization: true, importedMembership: { select: { id: true } } } } },
          },
        },
      }),
      this.prisma.localGroup.findMany({
        where: {
          area: principal.area,
          ...(filters.projectId ? { projectId: filters.projectId } : {}),
          ...(filters.department ? { department: { equals: filters.department, mode: "insensitive" } } : {}),
          ...(filters.organization ? { name: { contains: filters.organization, mode: "insensitive" } } : {}),
          ...(principal.role === "user" ? { OR: [{ createdById: principal.id }, { assignments: { some: { area: principal.area, userId: principal.id } } }] } : {}),
        },
        select: { name: true, department: true, municipality: true, community: true },
        orderBy: { name: "asc" },
      }),
    ]);
    const byTechnician = new Map<string, { activities: number; participations: number; locations: Set<string> }>();
    const byTheme = new Map<string, Set<string>>();
    const trained = new Map<string, { name: string; activities: Set<string>; participations: number; people: Set<string>; newPeople: Set<string> }>();
    const normalized = (value: string) => value.trim().toLocaleLowerCase("es");
    for (const activity of activities) {
      const location = [activity.department, activity.municipality, activity.community].filter(Boolean).join(", ");
      const theme = activity.thematicArea?.trim() || activity.topic?.trim() || "Sin temática";
      const thematicPeople = byTheme.get(theme) ?? new Set<string>();
      byTheme.set(theme, thematicPeople);
      for (const name of new Set(activity.fieldTechnicians.map((value) => value.trim()).filter(Boolean))) {
        const summary = byTechnician.get(name) ?? { activities: 0, participations: 0, locations: new Set<string>() };
        summary.activities += 1;
        summary.participations += activity.participations.length;
        if (location) summary.locations.add(location);
        byTechnician.set(name, summary);
      }
      for (const item of activity.participations) {
        thematicPeople.add(item.personId);
        const name = item.organization?.trim() || item.person.organization?.trim();
        if (!name) continue;
        const key = normalized(name);
        const group = trained.get(key) ?? { name, activities: new Set<string>(), participations: 0, people: new Set<string>(), newPeople: new Set<string>() };
        group.activities.add(activity.id);
        group.participations += 1;
        group.people.add(item.personId);
        if (!item.person.importedMembership) group.newPeople.add(item.personId);
        trained.set(key, group);
      }
    }
    return {
      thematic: [...byTheme].map(([label, values]) => ({ label, value: values.size })),
      technicians: [...byTechnician].map(([name, row]) => ({ name, ...row, locations: [...row.locations] })),
      trained: [...trained.values()].map((row) => ({ name: row.name, activities: row.activities.size, participations: row.participations, people: row.people.size, newPeople: row.newPeople.size })),
      untrained: groups.filter((group) => !trained.has(normalized(group.name))).map((group) => ({ name: group.name, location: [group.department, group.municipality, group.community].filter(Boolean).join(", ") })),
    };
  }

  async filterOptions(principal: AuthenticatedPrincipal) {
    const activity = { AND: [activityAccessWhere(principal), { status: ActivityStatus.active }] };
    const [activities, people] = await Promise.all([
      this.prisma.activity.findMany({ where: activity, select: { community: true, leadTechnician: true, fieldTechnicians: true } }),
      this.prisma.participation.findMany({
        where: { area: principal.area, status: ParticipationStatus.active, activity, ...(principal.role === "user" ? { createdById: principal.id } : {}) },
        select: { person: { select: { organization: true } } },
        distinct: ["personId"],
      }),
    ]);
    const options = (values: Array<string | null>) => [...new Set(values.flatMap((value) => value?.trim() || []))].sort((a, b) => a.localeCompare(b, "es-HN"));
    return {
      communities: options(activities.map((row) => row.community)),
      technicians: options(activities.flatMap((row) => [row.leadTechnician, ...row.fieldTechnicians])),
      organizations: options(people.map((row) => row.person.organization)),
    };
  }

  async listActivities(principal: AuthenticatedPrincipal, filters: ReportActivitiesQueryDto) {
    const where = buildActivityWhere(principal, filters);
    const pageSize = 20;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.activity.findMany({
        where,
        select: {
          id: true, activityCode: true, activityDate: true, topic: true, municipality: true,
          project: { select: { name: true } },
          _count: { select: { participations: { where: { status: ParticipationStatus.active } } } },
        },
        orderBy: [{ activityDate: "desc" }, { activityCode: "asc" }],
        skip: (filters.page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.activity.count({ where }),
    ]);
    return { items: items.map(({ _count, ...activity }) => ({ ...activity, participantCount: _count.participations })), total, page: filters.page, pageSize };
  }

  async exportCsv(principal: AuthenticatedPrincipal, filters: ReportQueryDto) {
    if (filters.startDate && filters.endDate && filters.startDate.slice(0, 10) > filters.endDate.slice(0, 10)) throw new ConflictException("La fecha inicial no puede ser posterior a la fecha final.");
    const activityWhere = buildActivityWhere(principal, filters);
    const personWhere = {
      ...(filters.sexCatalogId ? { sexCatalogId: filters.sexCatalogId } : {}),
      ...(filters.organization ? { organization: { contains: filters.organization, mode: "insensitive" as const } } : {}),
      ...(filters.ageGroup ? { birthDate: ageDateRange(filters.ageGroup) } : {}),
      ...(filters.peopleAge === "new" ? { importedMembership: { is: null } } : {}),
      ...(filters.peopleAge === "roster" ? { importedMembership: { isNot: null } } : {}),
    };
    const hasPersonFilter = Object.keys(personWhere).length > 0;
    const limit = 5000;
    let csv: string;
    let rowCount: number;
    if (filters.entity === "activities") {
      const rows = await this.prisma.activity.findMany({ where: activityWhere, select: { activityCode: true, activityDate: true, project: { select: { name: true } }, topic: true, leadTechnician: true, fieldTechnicians: true, department: true, municipality: true, community: true }, orderBy: [{ activityDate: "desc" }, { activityCode: "asc" }], take: limit + 1 });
      if (rows.length > limit) throw new PayloadTooLargeException("El reporte supera el límite de 5,000 filas. Aplica filtros para reducir los resultados.");
      rowCount = rows.length;
      csv = [["Código", "Fecha", "Proyecto", "Tema", "Técnico principal", "Técnicos de campo", "Departamento", "Municipio", "Comunidad"], ...rows.map((row) => [row.activityCode, row.activityDate, row.project.name, row.topic, row.leadTechnician, row.fieldTechnicians.join("; "), row.department, row.municipality, row.community])].map((row) => row.map(csvCell).join(",")).join("\r\n");
    } else if (filters.entity === "observations") {
      const where = { area: principal.area, status: ParticipationStatus.active, observations: { not: null }, AND: [{ NOT: { observations: "" } }, ...(filters.observationText?.split(/\s+/).filter(Boolean).map((term) => ({ observations: { contains: term, mode: "insensitive" as const } })) ?? []),
      ...(filters.registrationDate ? [{ createdAt: { gte: new Date(`${filters.registrationDate.slice(0, 10)}T00:00:00-06:00`), lt: new Date(new Date(`${filters.registrationDate.slice(0, 10)}T00:00:00-06:00`).getTime() + 86400000) } }] : []),], activity: activityWhere, ...(principal.role === "user" ? { createdById: principal.id } : {}) };
      const rows = await this.prisma.participation.findMany({ where, select: { observations: true, person: { select: { firstNames: true, lastNames: true, nationalId: true } }, activity: { select: { activityCode: true, activityDate: true, project: { select: { name: true } } } } }, orderBy: [{ participationDate: "desc" }, { participationCode: "asc" }], take: limit + 1 });
      if (rows.length > limit) throw new PayloadTooLargeException("El reporte supera el límite de 5,000 filas. Aplica filtros para reducir los resultados.");
      rowCount = rows.length;
      csv = [["Actividad", "Fecha", "Proyecto", "Participante", "DNI", "Observación"], ...rows.map((row) => [row.activity.activityCode, row.activity.activityDate, row.activity.project.name, `${row.person.firstNames} ${row.person.lastNames}`, row.person.nationalId, row.observations])].map((row) => row.map(csvCell).join(",")).join("\r\n");
    } else if (filters.entity === "attendance" || filters.entity === "activity_detail") {
      if (!filters.activityId) throw new ConflictException("Selecciona una actividad para exportar la lista de asistencia.");
      const rows = await this.prisma.participation.findMany({ where: { area: principal.area, status: ParticipationStatus.active, activity: activityWhere, ...(principal.role === "user" ? { createdById: principal.id } : {}), ...(hasPersonFilter ? { person: personWhere } : {}) }, select: { participationCode: true, participationDate: true, attended: true, signatureRecorded: true, observations: true, organization: true, person: { select: { firstNames: true, lastNames: true, nationalId: true, birthDate: true, organization: true, sex: { select: { name: true } } } }, activity: { select: { activityCode: true, activityDate: true, type: { select: { name: true } }, topic: true, objective: true, description: true, municipality: true, community: true, _count: { select: { evidences: { where: { isVoided: false } } } }, leadTechnician: true, fieldTechnicians: true, project: { select: { name: true } } } } }, orderBy: [{ participationDate: "asc" }, { participationCode: "asc" }], take: limit + 1 });
      if (rows.length > limit) throw new PayloadTooLargeException("La lista supera el límite de 5,000 personas. Aplica filtros para reducir los resultados.");
      rowCount = rows.length;
      const attendance = filters.entity === "attendance";
      const headers = attendance
        ? ["Actividad", "Proyecto", "Fecha", "Técnico principal", "Técnicos de campo", "N.º", "Nombre completo", "Identidad", "Sexo", "Edad", "Organización", "Asistencia", "Firma registrada", "Observaciones"]
        : ["ID actividad", "Proyecto", "Fecha", "Tipo", "Tema", "Objetivo", "Descripción", "Municipio", "Comunidad", "Técnico principal", "Técnicos de campo", "Participante", "Identidad", "Sexo", "Edad", "Organización", "Asistencia", "Firma registrada", "Evidencias vigentes"];
      csv = [headers, ...rows.map((row, index) => {
        const activity = row.activity;
        const base = [activity.activityCode, activity.project.name, activity.activityDate];
        const technicians = [activity.leadTechnician, activity.fieldTechnicians.join("; ")];
        const participant = [`${row.person.firstNames} ${row.person.lastNames}`, row.person.nationalId, row.person.sex?.name, ageAtToday(row.person.birthDate), row.organization ?? row.person.organization, row.attended ? "Asistió" : "No asistió", row.signatureRecorded ? "Sí" : "No"];
        return attendance
          ? [...base, ...technicians, index + 1, ...participant, row.observations]
          : [...base, activity.type?.name, activity.topic, activity.objective, activity.description, activity.municipality, activity.community, ...technicians, ...participant, activity._count.evidences];
      })].map((row) => row.map(csvCell).join(",")).join("\r\n");
    } else if (filters.entity === "group_participations") {
      const groupedActivityWhere = { AND: [activityWhere, { rosterGroupId: { not: null } }, ...(filters.groupDepartment ? [{ rosterGroup: { is: { department: { contains: filters.groupDepartment, mode: "insensitive" as const } } } }] : []), ...(filters.opinion ? [{ rosterGroup: { is: { opinionName: { contains: filters.opinion, mode: "insensitive" as const } } } }] : [])] };
      const rows = await this.prisma.participation.findMany({ where: { area: principal.area, status: ParticipationStatus.active, activity: groupedActivityWhere, ...(principal.role === "user" ? { createdById: principal.id } : {}), ...(hasPersonFilter ? { person: personWhere } : {}), ...(filters.search ? { OR: [{ person: { personCode: { contains: filters.search, mode: "insensitive" as const } } }, { person: { firstNames: { contains: filters.search, mode: "insensitive" as const } } }, { person: { lastNames: { contains: filters.search, mode: "insensitive" as const } } }, { activity: { activityCode: { contains: filters.search, mode: "insensitive" as const } } }, { activity: { topic: { contains: filters.search, mode: "insensitive" as const } } }, { activity: { rosterGroup: { is: { recordId: { contains: filters.search, mode: "insensitive" as const } } } } }] } : {}) }, select: { participationCode: true, participationDate: true, attended: true, activity: { select: { activityCode: true, activityDate: true, leadTechnician: true, fieldTechnicians: true, project: { select: { name: true } }, rosterGroup: { select: { recordId: true, department: true, municipality: true, opinionName: true } } } }, person: { select: { personCode: true, firstNames: true, lastNames: true } } }, orderBy: [{ participationDate: "desc" }, { participationCode: "asc" }], take: limit + 1 });
      if (rows.length > limit) throw new PayloadTooLargeException("El reporte supera el límite de 5,000 filas. Aplica filtros para reducir los resultados.");
      rowCount = rows.length;
      csv = [["Código de grupo", "Dictamen", "Departamento del grupo", "Municipio del grupo", "Código de actividad", "Fecha de actividad", "Proyecto", "Técnico principal", "Técnicos de campo", "Código de participación", "Fecha de participación", "Código de persona", "Nombre de persona", "Asistencia"], ...rows.map((row) => [row.activity.rosterGroup?.recordId, row.activity.rosterGroup?.opinionName, row.activity.rosterGroup?.department, row.activity.rosterGroup?.municipality, row.activity.activityCode, row.activity.activityDate, row.activity.project.name, row.activity.leadTechnician, row.activity.fieldTechnicians.join("; "), row.participationCode, row.participationDate, row.person.personCode, `${row.person.firstNames} ${row.person.lastNames}`, row.attended ? "Sí" : "No"])].map((row) => row.map(csvCell).join(",")).join("\r\n");
    } else {
      const rows = await this.prisma.participation.findMany({ where: { area: principal.area, status: ParticipationStatus.active, activity: activityWhere, ...(principal.role === "user" ? { createdById: principal.id } : {}), ...(hasPersonFilter ? { person: personWhere } : {}), ...(filters.search ? { OR: [{ person: { personCode: { contains: filters.search, mode: "insensitive" as const } } }, { person: { firstNames: { contains: filters.search, mode: "insensitive" as const } } }, { person: { lastNames: { contains: filters.search, mode: "insensitive" as const } } }, { activity: { activityCode: { contains: filters.search, mode: "insensitive" as const } } }, { activity: { topic: { contains: filters.search, mode: "insensitive" as const } } }] } : {}) }, select: { participationCode: true, participationDate: true, attended: true, organization: true, jobRole: true, activity: { select: { activityCode: true, project: { select: { name: true } } } }, person: { select: { personCode: true, firstNames: true, lastNames: true } } }, orderBy: [{ participationDate: "desc" }, { participationCode: "asc" }], take: limit + 1 });
      if (rows.length > limit) throw new PayloadTooLargeException("El reporte supera el límite de 5,000 filas. Aplica filtros para reducir los resultados.");
      rowCount = rows.length;
      csv = [["Código de participación", "Fecha", "Código de actividad", "Proyecto", "Código de persona", "Nombre de persona", "Organización", "Cargo", "Asistencia"], ...rows.map((row) => [row.participationCode, row.participationDate, row.activity.activityCode, row.activity.project.name, row.person.personCode, `${row.person.firstNames} ${row.person.lastNames}`, row.organization, row.jobRole, row.attended ? "Sí" : "No"])].map((row) => row.map(csvCell).join(",")).join("\r\n");
    }
    const auditedFilters = [filters.activityId ? `activityId:${filters.activityId}` : null, filters.projectId ? `projectId:${filters.projectId}` : null, filters.startDate ? `startDate:${filters.startDate.slice(0, 10)}` : null, filters.endDate ? `endDate:${filters.endDate.slice(0, 10)}` : null, filters.department ? `department:${filters.department.slice(0, 120)}` : null, filters.municipality ? `municipality:${filters.municipality.slice(0, 120)}` : null, filters.technician ? `technician:${filters.technician.slice(0, 120)}` : null, filters.opinion ? `opinion:${filters.opinion.slice(0, 255)}` : null, filters.groupDepartment ? `groupDepartment:${filters.groupDepartment.slice(0, 255)}` : null, `rows:${rowCount}`].filter((item): item is string => item !== null);
    await this.prisma.auditLog.create({ data: { area: principal.area, actorId: principal.id, entityType: "report", entityId: filters.activityId ?? randomUUID(), action: "exported_csv", fields: [`entity:${filters.entity}`, ...auditedFilters] } });
    return `\uFEFF${csv}`;
  }
}
