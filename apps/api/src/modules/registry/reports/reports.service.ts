import { ConflictException, Injectable, PayloadTooLargeException } from "@nestjs/common";
import { ActivityStatus, ParticipationStatus } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { activityAccessWhere } from "../common/access-filters.js";
import type { ReportQueryDto } from "../registry.dto.js";

const csvCell = (input: unknown) => {
  let value = input === null || input === undefined ? "" : input instanceof Date ? input.toISOString().slice(0, 10) : String(input);
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(value)) value = `'${value}`;
  return `"${value.replaceAll('"', '""')}"`;
};

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async exportCsv(principal: AuthenticatedPrincipal, filters: ReportQueryDto) {
    if (filters.startDate && filters.endDate && filters.startDate.slice(0, 10) > filters.endDate.slice(0, 10)) throw new ConflictException("La fecha inicial no puede ser posterior a la fecha final.");
    const start = filters.startDate ? new Date(`${filters.startDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const end = filters.endDate ? new Date(`${filters.endDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const activityWhere = { AND: [activityAccessWhere(principal), { area: principal.area, status: ActivityStatus.active }, ...(filters.projectId ? [{ projectId: filters.projectId }] : []), ...(start || end ? [{ activityDate: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } }] : []), ...(filters.department ? [{ department: { contains: filters.department, mode: "insensitive" as const } }] : []), ...(filters.municipality ? [{ municipality: { contains: filters.municipality, mode: "insensitive" as const } }] : [])] };
    const limit = 5000;
    let csv: string;
    let rowCount: number;
    if (filters.entity === "activities") {
      const rows = await this.prisma.activity.findMany({ where: activityWhere, select: { activityCode: true, activityDate: true, project: { select: { name: true } }, topic: true, leadTechnician: true, fieldTechnicians: true, department: true, municipality: true, community: true }, orderBy: [{ activityDate: "desc" }, { activityCode: "asc" }], take: limit + 1 });
      if (rows.length > limit) throw new PayloadTooLargeException("El reporte supera el límite de 5,000 filas. Aplica filtros para reducir los resultados.");
      rowCount = rows.length;
      csv = [["Código", "Fecha", "Proyecto", "Tema", "Técnico responsable", "Técnicos de campo", "Departamento", "Municipio", "Comunidad"], ...rows.map((row) => [row.activityCode, row.activityDate, row.project.name, row.topic, row.leadTechnician, row.fieldTechnicians.join("; "), row.department, row.municipality, row.community])].map((row) => row.map(csvCell).join(",")).join("\r\n");
    } else {
      const rows = await this.prisma.participation.findMany({ where: { area: principal.area, status: ParticipationStatus.active, activity: activityWhere, ...(principal.role === "user" ? { createdById: principal.id } : {}) }, select: { participationCode: true, participationDate: true, attended: true, organization: true, jobRole: true, activity: { select: { activityCode: true, project: { select: { name: true } } } }, person: { select: { personCode: true, firstNames: true, lastNames: true } } }, orderBy: [{ participationDate: "desc" }, { participationCode: "asc" }], take: limit + 1 });
      if (rows.length > limit) throw new PayloadTooLargeException("El reporte supera el límite de 5,000 filas. Aplica filtros para reducir los resultados.");
      rowCount = rows.length;
      csv = [["Código de participación", "Fecha", "Código de actividad", "Proyecto", "Código de persona", "Nombre de persona", "Organización", "Cargo", "Asistencia"], ...rows.map((row) => [row.participationCode, row.participationDate, row.activity.activityCode, row.activity.project.name, row.person.personCode, `${row.person.firstNames} ${row.person.lastNames}`, row.organization, row.jobRole, row.attended ? "Sí" : "No"])].map((row) => row.map(csvCell).join(",")).join("\r\n");
    }
    const auditedFilters = [filters.projectId ? `projectId:${filters.projectId}` : null, filters.startDate ? `startDate:${filters.startDate.slice(0, 10)}` : null, filters.endDate ? `endDate:${filters.endDate.slice(0, 10)}` : null, filters.department ? `department:${filters.department.slice(0, 120)}` : null, filters.municipality ? `municipality:${filters.municipality.slice(0, 120)}` : null, `rows:${rowCount}`].filter((item): item is string => item !== null);
    await this.prisma.auditLog.create({ data: { area: principal.area, actorId: principal.id, entityType: "report", entityId: filters.entity, action: "exported_csv", fields: auditedFilters } });
    return `\uFEFF${csv}`;
  }
}
