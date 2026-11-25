import { ageDateRange } from "../common/age-date-range.js";
import { ConflictException, Injectable } from "@nestjs/common";
import { ActivityStatus, ParticipationStatus, Prisma } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { activityAccessWhere } from "../common/access-filters.js";
import { IndicatorsService } from "../indicators/indicators.service.js";
import type { AnalysisFilterDto, GroupParticipationQueryDto, ObservationQueryDto } from "../registry.dto.js";

@Injectable()
export class AnalysisService {
  constructor(private readonly prisma: PrismaService, private readonly indicators: IndicatorsService) {}

  async dashboard(principal: AuthenticatedPrincipal, filters: AnalysisFilterDto) {
    if (filters.startDate && filters.endDate && filters.startDate.slice(0, 10) > filters.endDate.slice(0, 10)) throw new ConflictException("La fecha inicial no puede ser posterior a la fecha final.");
    const start = filters.startDate ? new Date(`${filters.startDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const end = filters.endDate ? new Date(`${filters.endDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const personWhere = this.personWhere(filters);
    const hasPersonFilter = Object.keys(personWhere).length > 0;
    const monthStart = filters.month ? new Date(`${filters.month}-01T00:00:00.000Z`) : undefined;
    const monthEnd = monthStart ? new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1)) : undefined;
    const activityWhere = { AND: [activityAccessWhere(principal), { area: principal.area, status: ActivityStatus.active }, ...(filters.projectId ? [{ projectId: filters.projectId }] : []), ...(start || end ? [{ activityDate: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } }] : []), ...(monthStart && monthEnd ? [{ activityDate: { gte: monthStart, lt: monthEnd } }] : []), ...(filters.department ? [{ department: { contains: filters.department, mode: "insensitive" as const } }] : []), ...(filters.municipality ? [{ municipality: { contains: filters.municipality, mode: "insensitive" as const } }] : []), ...(filters.community ? [{ community: { contains: filters.community, mode: "insensitive" as const } }] : []), ...(filters.topic ? [{ topic: { contains: filters.topic, mode: "insensitive" as const } }] : []), ...(filters.technician ? [{ fieldTechnicians: { has: filters.technician } }] : []), ...(filters.activityTypeId ? [{ typeCatalogId: filters.activityTypeId }] : []), ...(filters.indicatorId ? [{ activityIndicators: { some: { indicatorId: filters.indicatorId } } }] : []), ...(hasPersonFilter ? [{ participations: { some: { area: principal.area, status: ParticipationStatus.active, ...(principal.role === "user" ? { createdById: principal.id } : {}), person: personWhere } } }] : [])] };
    const participationWhere = { area: principal.area, status: ParticipationStatus.active, activity: activityWhere, ...(principal.role === "user" ? { createdById: principal.id } : {}), ...(hasPersonFilter ? { person: personWhere } : {}) };
    const [activityCount, participationCount, attendeeCount, uniquePeople, byLocation, byProject, coordinateGroups, charts] = await Promise.all([
      this.prisma.activity.count({ where: activityWhere }),
      this.prisma.participation.count({ where: participationWhere }),
      this.prisma.participation.count({ where: { ...participationWhere, attended: true } }),
      this.uniquePeopleCount(principal, filters, start, end),
      this.prisma.activity.groupBy({ by: ["department", "municipality"], where: activityWhere, _count: { id: true }, orderBy: { _count: { id: "desc" } } }),
      this.projectSummary(principal, filters, start, end),
      this.prisma.activity.groupBy({ by: ["latitude", "longitude"], where: { AND: [activityWhere, { latitude: { not: null, gte: 12, lte: 17 }, longitude: { not: null, gte: -90, lte: -82 } }] }, _count: { id: true }, orderBy: { _count: { id: "desc" } }, take: 250 }),
      this.dashboardCharts(principal, filters, start, end),
    ]);
    return {
      area: principal.area,
      filters: { ...filters, projectId: filters.projectId ?? null, startDate: filters.startDate ?? null, endDate: filters.endDate ?? null, department: filters.department ?? null, municipality: filters.municipality ?? null },
      definitions: { activities: "Actividades publicadas; borradores y anuladas excluidas.", participations: "Participaciones activas vinculadas a actividades publicadas.", attendees: "Participaciones activas con asistencia confirmada.", uniquePeople: "Personas distintas con asistencia confirmada en el rango; una persona cuenta una vez." },
      totals: { activities: activityCount, participations: participationCount, attendees: attendeeCount, uniquePeople },
      byProject,
      byLocation: byLocation.map((item) => ({ department: item.department ?? "Sin departamento", municipality: item.municipality ?? "Sin municipio", activities: item._count.id })),
      byPeopleLocation: charts.byPeopleLocation,
      byCoordinates: coordinateGroups.flatMap((item) => item.latitude !== null && item.longitude !== null ? [{ latitude: Number(item.latitude), longitude: Number(item.longitude), activities: item._count.id }] : []),
      charts: { bySex: charts.bySex, byAge: charts.byAge, byMonth: charts.byMonth, byTechnician: charts.byTechnician, byMunicipality: charts.byMunicipality, observations: charts.observations, indicators: charts.indicators },
      generatedAt: new Date().toISOString(),
    };
  }

  private dashboardCharts(principal: AuthenticatedPrincipal, filters: AnalysisFilterDto, start?: Date, end?: Date) {
    const clauses = [Prisma.sql`a.area = ${principal.area}::"program_area"`, Prisma.sql`a.status = 'active'`];
    if (principal.role === "user") clauses.push(Prisma.sql`(a.created_by_id = ${principal.id}::uuid OR EXISTS (SELECT 1 FROM activity_assignments aa WHERE aa.activity_id = a.id AND aa.area = a.area AND aa.user_id = ${principal.id}::uuid))`);
    if (filters.projectId) clauses.push(Prisma.sql`a.project_id = ${filters.projectId}::uuid`);
    if (start) clauses.push(Prisma.sql`a.activity_date >= ${start}::date`);
    if (end) clauses.push(Prisma.sql`a.activity_date <= ${end}::date`);
    if (filters.department) clauses.push(Prisma.sql`a.department ILIKE ${`%${filters.department}%`}`);
    if (filters.municipality) clauses.push(Prisma.sql`a.municipality ILIKE ${`%${filters.municipality}%`}`);
    clauses.push(...this.activitySqlFilters(filters));
    if (filters.organization) {
      const owner = principal.role === "user" ? Prisma.sql`AND pf.created_by_id = ${principal.id}::uuid` : Prisma.empty;
      clauses.push(Prisma.sql`EXISTS (
        SELECT 1 FROM participations pf JOIN people matched_person ON matched_person.id = pf.person_id AND matched_person.area = pf.area
        WHERE pf.activity_id = a.id AND pf.area = a.area AND pf.status = 'active' ${owner}
          AND ${Prisma.join(this.personSqlFilters(filters, "matched_person"), " AND ")}
      )`);
    }
    const where = Prisma.join(clauses, " AND ");
    const attendanceWhere = [Prisma.sql`a.area = ${principal.area}::"program_area"`, Prisma.sql`a.status = 'active'`, Prisma.sql`p.area = a.area`, Prisma.sql`p.status = 'active'`, Prisma.sql`p.attended = true`];
    if (principal.role === "user") attendanceWhere.push(Prisma.sql`p.created_by_id = ${principal.id}::uuid`, Prisma.sql`(a.created_by_id = ${principal.id}::uuid OR EXISTS (SELECT 1 FROM activity_assignments aa WHERE aa.activity_id = a.id AND aa.area = a.area AND aa.user_id = ${principal.id}::uuid))`);
    if (filters.projectId) attendanceWhere.push(Prisma.sql`a.project_id = ${filters.projectId}::uuid`);
    if (start) attendanceWhere.push(Prisma.sql`a.activity_date >= ${start}::date`);
    if (end) attendanceWhere.push(Prisma.sql`a.activity_date <= ${end}::date`);
    if (filters.department) attendanceWhere.push(Prisma.sql`a.department ILIKE ${`%${filters.department}%`}`);
    if (filters.municipality) attendanceWhere.push(Prisma.sql`a.municipality ILIKE ${`%${filters.municipality}%`}`);
    attendanceWhere.push(...this.activitySqlFilters(filters), ...this.personSqlFilters(filters, "person"));
    const attendance = Prisma.join(attendanceWhere, " AND ");
    return Promise.all([
      this.prisma.$queryRaw<Array<{ label: string; value: number }>>(Prisma.sql`SELECT COALESCE(c.name, 'Sin dato') label, COUNT(DISTINCT p.person_id)::int value FROM participations p JOIN people person ON person.id=p.person_id AND person.area=p.area LEFT JOIN catalog_items c ON c.id=person.sex_catalog_id AND c.area=person.area JOIN activities a ON a.id=p.activity_id AND a.area=p.area WHERE ${attendance} GROUP BY c.name ORDER BY value DESC LIMIT 12`),
      this.prisma.$queryRaw<Array<{ label: string; value: number }>>(Prisma.sql`SELECT CASE WHEN person.birth_date IS NULL THEN 'Sin dato' WHEN age(current_date, person.birth_date) < interval '6 years' THEN '0–5' WHEN age(current_date, person.birth_date) < interval '12 years' THEN '6–11' WHEN age(current_date, person.birth_date) < interval '18 years' THEN '12–17' WHEN age(current_date, person.birth_date) < interval '30 years' THEN '18–29' WHEN age(current_date, person.birth_date) < interval '60 years' THEN '30–59' ELSE '60+' END label, COUNT(DISTINCT p.person_id)::int value FROM participations p JOIN people person ON person.id=p.person_id AND person.area=p.area JOIN activities a ON a.id=p.activity_id AND a.area=p.area WHERE ${attendance} GROUP BY label ORDER BY MIN(person.birth_date) DESC NULLS LAST`),
      this.prisma.$queryRaw<Array<{ label: string; value: number }>>(Prisma.sql`SELECT to_char(date_trunc('month', a.activity_date), 'YYYY-MM') label, COUNT(*)::int value FROM activities a WHERE ${where} GROUP BY date_trunc('month', a.activity_date) ORDER BY label`),
      this.prisma.$queryRaw<Array<{ label: string; value: number }>>(Prisma.sql`SELECT t.label, COUNT(DISTINCT a.id)::int value FROM activities a CROSS JOIN LATERAL unnest(a.field_technicians) AS t(label) WHERE ${where} AND t.label IS NOT NULL AND btrim(t.label)<>'' GROUP BY t.label ORDER BY value DESC LIMIT 12`),
      this.prisma.$queryRaw<Array<{ label: string; value: number }>>(Prisma.sql`SELECT COALESCE(NULLIF(person.municipality,''), NULLIF(a.municipality,''), 'Sin municipio') label, COUNT(DISTINCT p.person_id)::int value FROM participations p JOIN people person ON person.id=p.person_id AND person.area=p.area JOIN activities a ON a.id=p.activity_id AND a.area=p.area WHERE ${attendance} GROUP BY 1 ORDER BY value DESC LIMIT 10`),
      this.prisma.$queryRaw<Array<{ label: string; value: number }>>(Prisma.sql`
        SELECT COALESCE(NULLIF(g.opinion_name, ''), g.record_id, a.activity_code) label, COUNT(*)::int value
        FROM participations p
        JOIN activities a ON a.id = p.activity_id AND a.area = p.area
        JOIN people person ON person.id = p.person_id AND person.area = p.area
        LEFT JOIN roster_groups g ON g.id = a.roster_group_id AND g.area = a.area
        WHERE ${where} AND p.status = 'active' AND btrim(p.observations) <> ''
          ${principal.role === "user" ? Prisma.sql`AND p.created_by_id = ${principal.id}::uuid` : Prisma.empty}
          AND ${Prisma.join([Prisma.sql`TRUE`, ...this.personSqlFilters(filters, "person")], " AND ")}
        GROUP BY a.id, a.activity_code, g.opinion_name, g.record_id
        ORDER BY value DESC, a.activity_code LIMIT 10
      `),
      this.prisma.$queryRaw<Array<{ department: string; municipality: string; activities: number }>>(Prisma.sql`SELECT COALESCE(NULLIF(person.department,''), NULLIF(a.department,''), 'Sin departamento') department, COALESCE(NULLIF(person.municipality,''), NULLIF(a.municipality,''), 'Sin municipio') municipality, COUNT(DISTINCT p.person_id)::int activities FROM participations p JOIN people person ON person.id=p.person_id AND person.area=p.area JOIN activities a ON a.id=p.activity_id AND a.area=p.area WHERE ${attendance} GROUP BY 1,2 ORDER BY activities DESC LIMIT 1000`),
      this.indicators.dashboardProgress(principal, filters),
    ]).then(([bySex, byAge, byMonth, byTechnician, byMunicipality, observations, byPeopleLocation, indicators]) => ({ bySex, byAge, byMonth, byTechnician, byMunicipality, observations, byPeopleLocation, indicators }));
  }

  async observationActivities(principal: AuthenticatedPrincipal) {
    return this.prisma.activity.findMany({
      where: { AND: [activityAccessWhere(principal), {
        status: ActivityStatus.active,
        participations: { some: {
          area: principal.area,
          status: ParticipationStatus.active,
          observations: { not: null },
          NOT: { observations: "" },
          ...(principal.role === "user" ? { createdById: principal.id } : {}),
        } },
      }] },
      select: { id: true, activityCode: true, topic: true, thematicArea: true },
      orderBy: [{ activityDate: "desc" }, { id: "asc" }],
    });
  }

  async observations(principal: AuthenticatedPrincipal, filters: ObservationQueryDto) {
    this.assertDateRange(filters.startDate, filters.endDate);
    const start = filters.startDate ? new Date(`${filters.startDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const end = filters.endDate ? new Date(`${filters.endDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const technician = filters.technician?.trim();
    const activityFilters = { AND: [activityAccessWhere(principal), { area: principal.area, status: ActivityStatus.active },
      ...(filters.activityId ? [{ id: filters.activityId }] : []),
      ...(filters.projectId ? [{ projectId: filters.projectId }] : []),
      ...(start || end ? [{ activityDate: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } }] : []),
      ...(filters.department ? [{ department: { contains: filters.department, mode: "insensitive" as const } }] : []),
      ...(filters.municipality ? [{ municipality: { contains: filters.municipality, mode: "insensitive" as const } }] : []),
      ...(technician ? [{ fieldTechnicians: { has: technician } }] : []),
    ] };
    const where = { area: principal.area, status: ParticipationStatus.active, observations: { not: null }, AND: [{ NOT: { observations: "" } }, ...(filters.observationText?.split(/\s+/).filter(Boolean).map((term) => ({ observations: { contains: term, mode: "insensitive" as const } })) ?? []),
      ...(filters.registrationDate ? [{ createdAt: { gte: new Date(`${filters.registrationDate.slice(0, 10)}T00:00:00-06:00`), lt: new Date(new Date(`${filters.registrationDate.slice(0, 10)}T00:00:00-06:00`).getTime() + 86400000) } }] : []),], activity: activityFilters, ...(principal.role === "user" ? { createdById: principal.id } : {}) };
    const pageSize = 20;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.participation.findMany({ where, select: { id: true, observations: true, person: { select: { personCode: true, firstNames: true, lastNames: true, nationalId: true } }, activity: { select: { id: true, activityCode: true, activityDate: true, topic: true, thematicArea: true, observations: true, project: { select: { name: true } } } } }, orderBy: [{ createdAt: "desc" }, { participationCode: "asc" }], skip: (filters.page - 1) * pageSize, take: pageSize }),
      this.prisma.participation.count({ where }),
    ]);
    return { items, total, page: filters.page, pageSize };
  }

  async groupParticipations(principal: AuthenticatedPrincipal, filters: GroupParticipationQueryDto) {
    this.assertDateRange(filters.startDate, filters.endDate);
    const start = filters.startDate?.slice(0, 10);
    const end = filters.endDate?.slice(0, 10);
    const pageSize = 100;
    type Match = { participationId: string; groupId: string; groupName: string; opinionId: string; opinionName: string; department: string | null; municipality: string | null; total: bigint };
    const matches = await this.prisma.$queryRaw<Match[]>(Prisma.sql`
      WITH scoped AS (
        SELECT p.id AS "participationId", p.person_id, a.id AS activity_id, a.activity_date,
          g.id AS "groupId", g.name AS "groupName", o.id AS "opinionId", o.name AS "opinionName",
          g.department, g.municipality
        FROM local_groups g
        JOIN group_opinions o ON o.id = g.opinion_id AND o.area = g.area
        JOIN participations p ON p.area = g.area AND p.status = 'active' AND p.attended
        JOIN people person ON person.id = p.person_id AND person.area = p.area
        JOIN activities a ON a.id = p.activity_id AND a.area = p.area AND a.status = 'active'
        WHERE g.area = ${principal.area}::"program_area"
          AND lower(btrim(coalesce(nullif(btrim(p.organization), ''), person.organization))) = lower(btrim(g.name))
          ${principal.role === "user" ? Prisma.sql`
            AND p.created_by_id = ${principal.id}::uuid
            AND (a.created_by_id = ${principal.id}::uuid OR EXISTS (
              SELECT 1 FROM activity_assignments aa
              WHERE aa.activity_id = a.id AND aa.area = a.area AND aa.user_id = ${principal.id}::uuid
            ))
            AND (g.created_by_id = ${principal.id}::uuid OR EXISTS (
              SELECT 1 FROM local_group_assignments ga
              WHERE ga.group_id = g.id AND ga.area = g.area AND ga.user_id = ${principal.id}::uuid
            ))
          ` : Prisma.empty}
          ${filters.projectId ? Prisma.sql`AND a.project_id = ${filters.projectId}::uuid AND g.project_id = ${filters.projectId}::uuid` : Prisma.empty}
          ${start ? Prisma.sql`AND a.activity_date >= ${start}::date` : Prisma.empty}
          ${end ? Prisma.sql`AND a.activity_date <= ${end}::date` : Prisma.empty}
          ${filters.technician ? Prisma.sql`AND (
            (${filters.technician} = '__sin_tecnico_asignado' AND NOT EXISTS (SELECT 1 FROM unnest(a.field_technicians) AS t(name) WHERE btrim(t.name) <> ''))
            OR EXISTS (SELECT 1 FROM unnest(a.field_technicians) AS t(name) WHERE btrim(t.name) = ${filters.technician})
          )` : Prisma.empty}
          ${filters.groupDepartment ? Prisma.sql`AND lower(btrim(g.department)) = lower(${filters.groupDepartment})` : Prisma.empty}
          ${filters.opinion ? Prisma.sql`AND (o.id::text = ${filters.opinion} OR lower(btrim(o.name)) = lower(${filters.opinion}))` : Prisma.empty}
      ), qualified AS (
        SELECT "groupId", activity_id FROM scoped GROUP BY "groupId", activity_id HAVING count(DISTINCT person_id) >= 3
      )
      SELECT s.*, count(*) OVER () AS total FROM scoped s
      JOIN qualified q ON q."groupId" = s."groupId" AND q.activity_id = s.activity_id
      ORDER BY s.activity_date DESC, s.activity_id, s."groupId", s."participationId"
      LIMIT ${pageSize} OFFSET ${(filters.page - 1) * pageSize}
    `);
    const records = await this.prisma.participation.findMany({
      where: { area: principal.area, id: { in: matches.map((match) => match.participationId) } },
      select: {
        id: true, participationCode: true, participationDate: true, attended: true, organization: true, jobRole: true,
        activity: { select: { id: true, activityCode: true, activityDate: true, leadTechnician: true, fieldTechnicians: true, topic: true, thematicArea: true, department: true, municipality: true, community: true, project: { select: { name: true } } } },
        person: { select: { personCode: true, nationalId: true, firstNames: true, lastNames: true } },
      },
    });
    const byId = new Map(records.map((record) => [record.id, record]));
    const items = matches.flatMap((match) => {
      const record = byId.get(match.participationId);
      if (!record) return [];
      return [{
        ...record,
        id: `${record.id}-${match.groupId}`,
        activity: { ...record.activity, group: { id: match.groupId, name: match.groupName, department: match.department, municipality: match.municipality, opinionId: match.opinionId, opinionName: match.opinionName } },
      }];
    });
    return { items, total: Number(matches[0]?.total ?? 0), page: filters.page, pageSize };
  }

  private assertDateRange(startDate?: string, endDate?: string): void {
    if (startDate && endDate && startDate.slice(0, 10) > endDate.slice(0, 10)) throw new ConflictException("La fecha inicial no puede ser posterior a la fecha final.");
  }

  private personWhere(filters: AnalysisFilterDto) {
    return {
      ...(filters.sexCatalogId ? { sexCatalogId: filters.sexCatalogId } : {}),
      ...(filters.organization ? { organization: { equals: filters.organization, mode: "insensitive" as const } } : {}),
      ...(filters.ageGroup ? { birthDate: ageDateRange(filters.ageGroup) } : {}),
      ...(filters.peopleAge === "new" ? { importedMembership: { is: null } } : {}),
      ...(filters.peopleAge === "roster" ? { importedMembership: { isNot: null } } : {}),
    };
  }

  private activitySqlFilters(filters: AnalysisFilterDto): Prisma.Sql[] {
    const clauses: Prisma.Sql[] = [];
    if (filters.month) clauses.push(Prisma.sql`a.activity_date >= ${new Date(`${filters.month}-01T00:00:00.000Z`)}::date AND a.activity_date < ${( () => { const date = new Date(`${filters.month}-01T00:00:00.000Z`); return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)); })()}::date`);
    if (filters.community) clauses.push(Prisma.sql`a.community ILIKE ${`%${filters.community}%`}`);
    if (filters.topic) clauses.push(Prisma.sql`a.topic ILIKE ${`%${filters.topic}%`}`);
    if (filters.technician) clauses.push(Prisma.sql`${filters.technician} = ANY(a.field_technicians)`);
    if (filters.activityTypeId) clauses.push(Prisma.sql`a.type_catalog_id = ${filters.activityTypeId}::uuid`);
    if (filters.indicatorId) clauses.push(Prisma.sql`EXISTS (SELECT 1 FROM activity_indicators ai WHERE ai.activity_id = a.id AND ai.area = a.area AND ai.indicator_id = ${filters.indicatorId}::uuid)`);
    return clauses;
  }

  private personSqlFilters(filters: AnalysisFilterDto, alias: "person" | "matched_person"): Prisma.Sql[] {
    const person = Prisma.raw(alias);
    const clauses: Prisma.Sql[] = [];
    if (filters.sexCatalogId) clauses.push(Prisma.sql`${person}.sex_catalog_id = ${filters.sexCatalogId}::uuid`);
    if (filters.organization) clauses.push(Prisma.sql`lower(${person}.organization) = lower(${filters.organization})`);
    if (filters.peopleAge === "new") clauses.push(Prisma.sql`NOT EXISTS (SELECT 1 FROM roster_memberships rm WHERE rm.person_id = ${person}.id AND rm.area = ${person}.area)`);
    if (filters.peopleAge === "roster") clauses.push(Prisma.sql`EXISTS (SELECT 1 FROM roster_memberships rm WHERE rm.person_id = ${person}.id AND rm.area = ${person}.area)`);
    if (filters.ageGroup) {
      const range = ageDateRange(filters.ageGroup);
      if (range.gte) clauses.push(Prisma.sql`${person}.birth_date >= ${range.gte}::date`);
      if (range.lt) clauses.push(Prisma.sql`${person}.birth_date < ${range.lt}::date`);
    }
    return clauses;
  }

  private projectSummary(principal: AuthenticatedPrincipal, filters: AnalysisFilterDto, start?: Date, end?: Date) {
    const clauses = [Prisma.sql`pr.area = ${principal.area}::"program_area"`, Prisma.sql`a.status = 'active'`, Prisma.sql`a.area = ${principal.area}::"program_area"`];
    if (principal.role === "user") clauses.push(Prisma.sql`(a.created_by_id = ${principal.id}::uuid OR EXISTS (SELECT 1 FROM activity_assignments aa WHERE aa.activity_id = a.id AND aa.area = a.area AND aa.user_id = ${principal.id}::uuid))`);
    if (filters.projectId) clauses.push(Prisma.sql`a.project_id = ${filters.projectId}::uuid`);
    if (start) clauses.push(Prisma.sql`a.activity_date >= ${start}::date`);
    if (end) clauses.push(Prisma.sql`a.activity_date <= ${end}::date`);
    if (filters.department) clauses.push(Prisma.sql`a.department ILIKE ${`%${filters.department}%`}`);
    if (filters.municipality) clauses.push(Prisma.sql`a.municipality ILIKE ${`%${filters.municipality}%`}`);
    clauses.push(...this.activitySqlFilters(filters));
    const personFilters = this.personSqlFilters(filters, "matched_person");
    if (personFilters.length) clauses.push(Prisma.sql`EXISTS (SELECT 1 FROM participations pf JOIN people matched_person ON matched_person.id = pf.person_id AND matched_person.area = pf.area WHERE pf.activity_id = a.id AND pf.area = a.area AND pf.status = 'active' ${principal.role === "user" ? Prisma.sql`AND pf.created_by_id = ${principal.id}::uuid` : Prisma.empty} AND ${Prisma.join(personFilters, " AND ")})`);
    const participationOwner = principal.role === "user" ? Prisma.sql`AND p.created_by_id = ${principal.id}::uuid` : Prisma.empty;
    const personFiltersForCount = this.personSqlFilters(filters, "person");
    const participationFilter = personFiltersForCount.length ? Prisma.sql`person.id IS NOT NULL` : Prisma.sql`p.id IS NOT NULL`;
    return this.prisma.$queryRaw<Array<{ id: string; name: string; code: string | null; activities: number; participations: number; attendees: number }>>(Prisma.sql`
      SELECT pr.id, pr.name, pr.code,
        COUNT(DISTINCT a.id)::int AS activities,
        COUNT(p.id) FILTER (WHERE ${participationFilter})::int AS participations,
        COUNT(p.id) FILTER (WHERE p.attended = true AND ${participationFilter})::int AS attendees
      FROM projects pr
      JOIN activities a ON a.project_id = pr.id AND a.area = pr.area
      LEFT JOIN participations p ON p.activity_id = a.id AND p.area = a.area AND p.status = 'active' ${participationOwner}
      LEFT JOIN people person ON person.id = p.person_id AND person.area = p.area ${personFiltersForCount.length ? Prisma.sql`AND ${Prisma.join(personFiltersForCount, " AND ")}` : Prisma.empty}
      WHERE ${Prisma.join(clauses, " AND ")}
      GROUP BY pr.id, pr.name, pr.code
      ORDER BY pr.name ASC
      LIMIT 100
    `);
  }

  private async uniquePeopleCount(principal: AuthenticatedPrincipal, filters: AnalysisFilterDto, start?: Date, end?: Date) {
    const clauses = [Prisma.sql`p.area = ${principal.area}::"program_area"`, Prisma.sql`p.status = 'active'`, Prisma.sql`p.attended = true`, Prisma.sql`a.status = 'active'`, Prisma.sql`a.area = ${principal.area}::"program_area"`];
    if (principal.role === "user") clauses.push(Prisma.sql`(a.created_by_id = ${principal.id}::uuid OR EXISTS (SELECT 1 FROM activity_assignments aa WHERE aa.activity_id = a.id AND aa.area = a.area AND aa.user_id = ${principal.id}::uuid))`, Prisma.sql`p.created_by_id = ${principal.id}::uuid`);
    if (filters.projectId) clauses.push(Prisma.sql`a.project_id = ${filters.projectId}::uuid`);
    if (start) clauses.push(Prisma.sql`a.activity_date >= ${start}::date`);
    if (end) clauses.push(Prisma.sql`a.activity_date <= ${end}::date`);
    if (filters.department) clauses.push(Prisma.sql`a.department ILIKE ${`%${filters.department}%`}`);
    if (filters.municipality) clauses.push(Prisma.sql`a.municipality ILIKE ${`%${filters.municipality}%`}`);
    clauses.push(...this.activitySqlFilters(filters), ...this.personSqlFilters(filters, "person"));
    const [row] = await this.prisma.$queryRaw<Array<{ count: number }>>(Prisma.sql`
      SELECT COUNT(DISTINCT p.person_id)::int AS count
      FROM participations p
      JOIN activities a ON a.id = p.activity_id AND a.area = p.area
      JOIN people person ON person.id = p.person_id AND person.area = p.area
      WHERE ${Prisma.join(clauses, " AND ")}
    `);
    return row.count;
  }
}
