import { ConflictException, Injectable } from "@nestjs/common";
import { ActivityStatus, ParticipationStatus, Prisma } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { activityAccessWhere } from "../common/access-filters.js";
import type { AnalysisFilterDto } from "../registry.dto.js";

@Injectable()
export class AnalysisService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(principal: AuthenticatedPrincipal, filters: AnalysisFilterDto) {
    if (filters.startDate && filters.endDate && filters.startDate.slice(0, 10) > filters.endDate.slice(0, 10)) throw new ConflictException("La fecha inicial no puede ser posterior a la fecha final.");
    const start = filters.startDate ? new Date(`${filters.startDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const end = filters.endDate ? new Date(`${filters.endDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const activityWhere = { AND: [activityAccessWhere(principal), { area: principal.area, status: ActivityStatus.active }, ...(filters.projectId ? [{ projectId: filters.projectId }] : []), ...(start || end ? [{ activityDate: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } }] : []), ...(filters.department ? [{ department: { contains: filters.department, mode: "insensitive" as const } }] : []), ...(filters.municipality ? [{ municipality: { contains: filters.municipality, mode: "insensitive" as const } }] : [])] };
    const participationWhere = { area: principal.area, status: ParticipationStatus.active, activity: activityWhere, ...(principal.role === "user" ? { createdById: principal.id } : {}) };
    const [activityCount, participationCount, attendeeCount, uniquePeople, byLocation, byProject] = await Promise.all([
      this.prisma.activity.count({ where: activityWhere }),
      this.prisma.participation.count({ where: participationWhere }),
      this.prisma.participation.count({ where: { ...participationWhere, attended: true } }),
      this.uniquePeopleCount(principal, filters, start, end),
      this.prisma.activity.groupBy({ by: ["department", "municipality"], where: activityWhere, _count: { id: true }, orderBy: { _count: { id: "desc" } }, take: 20 }),
      this.projectSummary(principal, filters, start, end),
    ]);
    return {
      area: principal.area,
      filters: { projectId: filters.projectId ?? null, startDate: filters.startDate ?? null, endDate: filters.endDate ?? null, department: filters.department ?? null, municipality: filters.municipality ?? null },
      definitions: { activities: "Actividades publicadas; borradores y anuladas excluidas.", participations: "Participaciones activas vinculadas a actividades publicadas.", attendees: "Participaciones activas con asistencia confirmada.", uniquePeople: "Personas distintas con asistencia confirmada en el rango; una persona cuenta una vez." },
      totals: { activities: activityCount, participations: participationCount, attendees: attendeeCount, uniquePeople },
      byProject,
      byLocation: byLocation.map((item) => ({ department: item.department ?? "Sin departamento", municipality: item.municipality ?? "Sin municipio", activities: item._count.id })),
      generatedAt: new Date().toISOString(),
    };
  }

  private projectSummary(principal: AuthenticatedPrincipal, filters: AnalysisFilterDto, start?: Date, end?: Date) {
    const clauses = [Prisma.sql`pr.area = ${principal.area}::"program_area"`, Prisma.sql`a.status = 'active'`, Prisma.sql`a.area = ${principal.area}::"program_area"`];
    if (principal.role === "user") clauses.push(Prisma.sql`(a.created_by_id = ${principal.id}::uuid OR EXISTS (SELECT 1 FROM activity_assignments aa WHERE aa.activity_id = a.id AND aa.area = a.area AND aa.user_id = ${principal.id}::uuid))`);
    if (filters.projectId) clauses.push(Prisma.sql`a.project_id = ${filters.projectId}::uuid`);
    if (start) clauses.push(Prisma.sql`a.activity_date >= ${start}::date`);
    if (end) clauses.push(Prisma.sql`a.activity_date <= ${end}::date`);
    if (filters.department) clauses.push(Prisma.sql`a.department ILIKE ${`%${filters.department}%`}`);
    if (filters.municipality) clauses.push(Prisma.sql`a.municipality ILIKE ${`%${filters.municipality}%`}`);
    const participationOwner = principal.role === "user" ? Prisma.sql`AND p.created_by_id = ${principal.id}::uuid` : Prisma.empty;
    return this.prisma.$queryRaw<Array<{ id: string; name: string; code: string | null; activities: number; participations: number; attendees: number }>>(Prisma.sql`
      SELECT pr.id, pr.name, pr.code,
        COUNT(DISTINCT a.id)::int AS activities,
        COUNT(p.id)::int AS participations,
        COUNT(p.id) FILTER (WHERE p.attended = true)::int AS attendees
      FROM projects pr
      JOIN activities a ON a.project_id = pr.id AND a.area = pr.area
      LEFT JOIN participations p ON p.activity_id = a.id AND p.area = a.area AND p.status = 'active' ${participationOwner}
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
    const [row] = await this.prisma.$queryRaw<Array<{ count: number }>>(Prisma.sql`
      SELECT COUNT(DISTINCT p.person_id)::int AS count
      FROM participations p
      JOIN activities a ON a.id = p.activity_id AND a.area = p.area
      WHERE ${Prisma.join(clauses, " AND ")}
    `);
    return row.count;
  }
}
