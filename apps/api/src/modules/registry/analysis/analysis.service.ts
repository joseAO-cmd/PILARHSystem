import { ConflictException, Injectable } from "@nestjs/common";
import { ActivityStatus, ParticipationStatus } from "../../../generated/prisma/client.js";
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
    const participationWhere = { area: principal.area, status: ParticipationStatus.active, activity: activityWhere };
    const [activityCount, participationCount, attendeeCount, uniquePeople, byLocation, projects] = await this.prisma.$transaction([
      this.prisma.activity.count({ where: activityWhere }),
      this.prisma.participation.count({ where: participationWhere }),
      this.prisma.participation.count({ where: { ...participationWhere, attended: true } }),
      this.prisma.participation.groupBy({ by: ["personId"], where: { ...participationWhere, attended: true }, _count: { personId: true } }),
      this.prisma.activity.groupBy({ by: ["department", "municipality"], where: activityWhere, _count: { id: true }, orderBy: { _count: { id: "desc" } }, take: 20 }),
      this.prisma.project.findMany({ where: { area: principal.area, ...(filters.projectId ? { id: filters.projectId } : {}), activities: { some: activityWhere } }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" }, take: 100 }),
    ]);
    const byProject = await Promise.all(projects.map(async (project) => {
      const scopedProjectActivityWhere = { AND: [activityWhere, { projectId: project.id }] };
      const [activities, participations, attendees] = await Promise.all([
        this.prisma.activity.count({ where: scopedProjectActivityWhere }),
        this.prisma.participation.count({ where: { area: principal.area, status: ParticipationStatus.active, activity: scopedProjectActivityWhere } }),
        this.prisma.participation.count({ where: { area: principal.area, status: ParticipationStatus.active, attended: true, activity: scopedProjectActivityWhere } }),
      ]);
      return { id: project.id, name: project.name, code: project.code, activities, participations, attendees };
    }));
    return {
      area: principal.area,
      filters: { projectId: filters.projectId ?? null, startDate: filters.startDate ?? null, endDate: filters.endDate ?? null, department: filters.department ?? null, municipality: filters.municipality ?? null },
      definitions: { activities: "Actividades publicadas; borradores y anuladas excluidas.", participations: "Participaciones activas vinculadas a actividades publicadas.", attendees: "Participaciones activas con asistencia confirmada.", uniquePeople: "Personas distintas con asistencia confirmada en el rango; una persona cuenta una vez." },
      totals: { activities: activityCount, participations: participationCount, attendees: attendeeCount, uniquePeople: uniquePeople.length },
      byProject,
      byLocation: byLocation.map((item) => ({ department: item.department ?? "Sin departamento", municipality: item.municipality ?? "Sin municipio", activities: item._count.id })),
      generatedAt: new Date().toISOString(),
    };
  }
}
