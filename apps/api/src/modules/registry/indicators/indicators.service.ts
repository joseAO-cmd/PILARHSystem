import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ActivityStatus, CatalogType, IndicatorMeasurement, ParticipationStatus, UserRole } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { activityAccessWhere } from "../common/access-filters.js";
import { AuditLogService } from "../common/audit-log.service.js";
import type { AnalysisFilterDto, IndicatorWriteDto } from "../registry.dto.js";

@Injectable()
export class IndicatorsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditLogService) {}

  async list(principal: AuthenticatedPrincipal, filters: AnalysisFilterDto, includeInactive = false) {
    if (filters.startDate && filters.endDate && filters.startDate.slice(0, 10) > filters.endDate.slice(0, 10)) throw new ConflictException("La fecha inicial no puede ser posterior a la fecha final.");
    const indicators = await this.prisma.indicator.findMany({
      where: { area: principal.area, ...(principal.role === UserRole.user ? { isBackupImported: false } : {}), ...(includeInactive && principal.role === UserRole.administrador ? {} : { isActive: true }), ...(filters.projectId ? { OR: [{ projectId: filters.projectId }, { projectId: null }] } : {}) },
      include: { project: { select: { id: true, name: true, code: true } }, sex: { select: { name: true } } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }], take: 200,
    });
    const items = await Promise.all(indicators.map(async (indicator) => ({ ...indicator, value: await this.measure(principal, indicator, filters) })));
    return { items, filters: { ...filters, area: principal.area }, definitions: MEASURE_DEFINITIONS };
  }

  async dashboardProgress(principal: AuthenticatedPrincipal, filters: AnalysisFilterDto) {
    const indicators = await this.prisma.indicator.findMany({
      where: { area: principal.area, ...(principal.role === UserRole.user ? { isBackupImported: false } : {}), isActive: true, ...(filters.projectId ? { OR: [{ projectId: filters.projectId }, { projectId: null }] } : {}) },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }], take: 20,
    });
    return Promise.all(indicators.map(async (indicator) => ({ id: indicator.id, label: indicator.name, value: await this.measure(principal, indicator, filters), target: Number(indicator.target), unit: indicator.unit })));
  }

  async create(principal: AuthenticatedPrincipal, input: IndicatorWriteDto) {
    this.assertAdmin(principal);
    await this.validateRelations(principal, input);
    return this.prisma.$transaction(async (tx) => {
      const indicator = await tx.indicator.create({ data: { ...indicatorData(input), area: principal.area, createdById: principal.id }, include: { project: true, sex: true } });
      await this.audit.record(tx, principal, "indicator", indicator.id, "created", Object.keys(indicatorData(input)));
      return indicator;
    });
  }

  async update(principal: AuthenticatedPrincipal, id: string, input: IndicatorWriteDto) {
    this.assertAdmin(principal);
    const current = await this.prisma.indicator.findFirst({ where: { id, area: principal.area } });
    if (!current) throw new NotFoundException("No se encontró el indicador en este ámbito.");
    await this.validateRelations(principal, input);
    return this.prisma.$transaction(async (tx) => {
      const indicator = await tx.indicator.update({ where: { id, area: principal.area }, data: { ...indicatorData(input), updatedById: principal.id }, include: { project: true, sex: true } });
      await this.audit.record(tx, principal, "indicator", id, "updated", Object.keys(indicatorData(input)));
      return indicator;
    });
  }

  async setActive(principal: AuthenticatedPrincipal, id: string, isActive: boolean) {
    this.assertAdmin(principal);
    const current = await this.prisma.indicator.findFirst({ where: { id, area: principal.area }, select: { id: true } });
    if (!current) throw new NotFoundException("No se encontró el indicador en este ámbito.");
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.indicator.update({ where: { id, area: principal.area }, data: { isActive, updatedById: principal.id } });
      await this.audit.record(tx, principal, "indicator", id, isActive ? "activated" : "deactivated", ["isActive"]);
      return item;
    });
  }

  private async measure(principal: AuthenticatedPrincipal, indicator: { id: string; measurement: IndicatorMeasurement; sexCatalogId: string | null }, filters: AnalysisFilterDto) {
    const from = filters.startDate ? new Date(`${filters.startDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const until = filters.endDate ? new Date(`${filters.endDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    if (from && until && from > until) throw new ConflictException("La fecha inicial no puede ser posterior a la fecha final.");
    const activityWhere = (withoutPeriod = false) => ({
      AND: [activityAccessWhere(principal), { area: principal.area, status: ActivityStatus.active, activityIndicators: { some: { area: principal.area, indicatorId: indicator.id } } },
        ...(filters.projectId ? [{ projectId: filters.projectId }] : []),
        ...(filters.department ? [{ department: { equals: filters.department, mode: "insensitive" as const } }] : []),
        ...(filters.municipality ? [{ municipality: { equals: filters.municipality, mode: "insensitive" as const } }] : []),
        ...(!withoutPeriod && (from || until) ? [{ activityDate: { ...(!withoutPeriod && from ? { gte: from } : {}), ...(!withoutPeriod && until ? { lte: until } : {}) } }] : []),
      ],
    });
    const activities = activityWhere(false);
    if (indicator.measurement === IndicatorMeasurement.activities) return this.prisma.activity.count({ where: activities });
    const participationWhere = { area: principal.area, status: ParticipationStatus.active, activity: activities, ...(indicator.measurement === IndicatorMeasurement.attendees ? { attended: true } : {}), ...(indicator.sexCatalogId ? { person: { sexCatalogId: indicator.sexCatalogId } } : {}) };
    if (indicator.measurement === IndicatorMeasurement.participations || indicator.measurement === IndicatorMeasurement.attendees) return this.prisma.participation.count({ where: participationWhere });
    if (indicator.measurement === IndicatorMeasurement.new_people) {
      const candidates = await this.prisma.participation.groupBy({ by: ["personId"], where: participationWhere, _min: { participationDate: true } });
      if (!candidates.length) return 0;
      const firstParticipations = await this.prisma.participation.groupBy({
        by: ["personId"],
        where: {
          area: principal.area, status: ParticipationStatus.active, personId: { in: candidates.map((item) => item.personId) },
          activity: { AND: [activityAccessWhere(principal), { area: principal.area, status: ActivityStatus.active }] },
          ...(indicator.sexCatalogId ? { person: { sexCatalogId: indicator.sexCatalogId } } : {}),
        },
        _min: { participationDate: true },
      });
      return firstParticipations.filter((row) => Boolean(row._min.participationDate && (!from || row._min.participationDate >= from) && (!until || row._min.participationDate <= until))).length;
    }
    const grouped = await this.prisma.participation.groupBy({
      by: ["personId"],
      where: participationWhere,
      _min: { participationDate: true },
    });
    return grouped.length;
  }

  private async validateRelations(principal: AuthenticatedPrincipal, input: IndicatorWriteDto) {
    if (input.projectId && !await this.prisma.project.findFirst({ where: { id: input.projectId, area: principal.area }, select: { id: true } })) throw new ConflictException("El proyecto no pertenece a este ámbito.");
    if (input.sexCatalogId) {
      if (input.measurement === IndicatorMeasurement.activities) throw new ConflictException("El cálculo de actividades no admite segmentación por sexo.");
      if (!await this.prisma.catalogItem.findFirst({ where: { id: input.sexCatalogId, area: principal.area, type: CatalogType.sex, isActive: true }, select: { id: true } })) throw new ConflictException("El catálogo de sexo no está activo en este ámbito.");
    }
  }

  private assertAdmin(principal: AuthenticatedPrincipal) {
    if (principal.role !== UserRole.administrador) throw new ForbiddenException("Sólo un administrador puede administrar indicadores.");
  }
}

const MEASURE_DEFINITIONS = {
  unique_people: "Personas distintas con una participación activa en actividades publicadas asociadas al indicador.",
  participations: "Participaciones activas en actividades publicadas asociadas al indicador.",
  attendees: "Participaciones activas con asistencia confirmada en actividades publicadas asociadas al indicador.",
  activities: "Actividades publicadas asociadas al indicador.",
  new_people: "Personas cuya primera participación activa visible para este ámbito cae dentro del período seleccionado.",
} as const;

function indicatorData(input: IndicatorWriteDto) {
  return { name: input.name, unit: input.unit, target: input.target, description: input.description || null, measurement: input.measurement, sexCatalogId: input.sexCatalogId || null, projectId: input.projectId || null, sortOrder: input.sortOrder };
}
