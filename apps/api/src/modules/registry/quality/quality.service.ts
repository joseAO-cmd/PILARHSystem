import { ConflictException, Injectable } from "@nestjs/common";
import { ActivityStatus, ParticipationStatus } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { activityAccessWhere } from "../common/access-filters.js";
import type { QualityListQueryDto } from "../registry.dto.js";

@Injectable()
export class QualityService {
  constructor(private readonly prisma: PrismaService) {}

  async list(principal: AuthenticatedPrincipal, query: QualityListQueryDto) {
    if (query.startDate && query.endDate && query.startDate.slice(0, 10) > query.endDate.slice(0, 10)) throw new ConflictException("La fecha inicial no puede ser posterior a la fecha final.");
    const start = query.startDate ? new Date(`${query.startDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const end = query.endDate ? new Date(`${query.endDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const where = { AND: [activityAccessWhere(principal), { area: principal.area, status: ActivityStatus.active },
      ...(query.activityId ? [{ id: query.activityId }] : []),
      ...(query.projectId ? [{ projectId: query.projectId }] : []),
      ...(start || end ? [{ activityDate: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } }] : []),
    ] };
    const pageSize = 20;
    const [activities, total] = await this.prisma.$transaction([
      this.prisma.activity.findMany({ where, select: {
        id: true, activityCode: true, activityDate: true, topic: true, leadTechnician: true, typeCatalogId: true, methodology: true,
        department: true, municipality: true, community: true, project: { select: { name: true } },
        evidences: { where: { isVoided: false }, select: { id: true }, take: 1 },
        participations: { where: { status: ParticipationStatus.active }, select: { id: true }, take: 1 },
      }, orderBy: [{ activityDate: "desc" }, { activityCode: "asc" }], skip: (query.page - 1) * pageSize, take: pageSize }),
      this.prisma.activity.count({ where }),
    ]);
    const issues = activities.flatMap((activity) => {
      const base = { activityId: activity.id, activityCode: activity.activityCode, date: activity.activityDate, title: activity.topic || activity.leadTechnician, project: activity.project.name };
      return [
        ...(activity.evidences.length ? [] : [{ ...base, code: "missing_evidence", severity: "warning" as const, label: "Sin evidencia vigente", detail: "Agrega evidencia o registra el motivo por el que no aplica." }]),
        ...(activity.participations.length ? [] : [{ ...base, code: "no_participations", severity: "info" as const, label: "Sin participaciones activas", detail: "Confirma si esta actividad requiere registrar participantes." }]),
        ...(activity.typeCatalogId && activity.methodology ? [] : [{ ...base, code: "incomplete_classification", severity: "info" as const, label: "Clasificación por completar", detail: "Tipo de actividad y metodología son campos opcionales; completa los que correspondan." }]),
        ...(activity.department || activity.municipality || activity.community ? [] : [{ ...base, code: "incomplete_location", severity: "info" as const, label: "Ubicación por completar", detail: "No se capturó departamento, municipio ni comunidad." }]),
      ];
    });
    return { items: issues, totalActivities: total, page: query.page, pageSize, filters: { area: principal.area, projectId: query.projectId ?? null, startDate: query.startDate ?? null, endDate: query.endDate ?? null }, definitions: { missing_evidence: "Actividad publicada sin evidencia vigente.", no_participations: "Actividad publicada sin participaciones activas.", incomplete_classification: "Falta tipo de actividad o metodología. Estos campos son opcionales y la señal es informativa.", incomplete_location: "Faltan departamento, municipio y comunidad; esta señal es informativa." } };
  }
}
