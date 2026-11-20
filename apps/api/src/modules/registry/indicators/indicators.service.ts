import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { CatalogType, IndicatorMeasurement, UserRole, type Prisma } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { AuditLogService } from "../common/audit-log.service.js";
import type { AnalysisFilterDto, IndicatorWriteDto } from "../registry.dto.js";

import { IndicatorMeasurementQueries } from "./indicator-measurement.queries.js";

function indicatorVisibility(principal: AuthenticatedPrincipal): Prisma.IndicatorWhereInput {
  return principal.role === UserRole.user
    ? { OR: [{ isBackupImported: false }, { createdById: principal.id }] }
    : {};
}

@Injectable()
export class IndicatorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly measurements: IndicatorMeasurementQueries,
  ) {}

  async list(principal: AuthenticatedPrincipal, filters: AnalysisFilterDto, includeInactive = false) {
    if (filters.startDate && filters.endDate && filters.startDate.slice(0, 10) > filters.endDate.slice(0, 10)) throw new ConflictException("La fecha inicial no puede ser posterior a la fecha final.");
    const indicators = await this.prisma.indicator.findMany({
      where: { area: principal.area, AND: [
        indicatorVisibility(principal),
        ...(includeInactive && (principal.role === UserRole.administrador || principal.generalAnalysis) ? [] : [{ isActive: true }]),
        ...(filters.projectId ? [{ OR: [{ projectId: filters.projectId }, { projectId: null }] }] : []),
      ] },
      include: { project: { select: { id: true, name: true, code: true } }, sex: { select: { name: true } } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }], take: 200,
    });
    const items = await Promise.all(indicators.map(async (indicator) => ({ ...indicator, value: await this.measurements.measure(principal, indicator, filters) })));
    return { items, filters: { ...filters, area: principal.area }, definitions: MEASURE_DEFINITIONS };
  }

  async dashboardProgress(principal: AuthenticatedPrincipal, filters: AnalysisFilterDto) {
    const indicators = await this.prisma.indicator.findMany({
      where: { area: principal.area, isActive: true, AND: [
        indicatorVisibility(principal),
        ...(filters.projectId ? [{ OR: [{ projectId: filters.projectId }, { projectId: null }] }] : []),
      ] },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }], take: 20,
    });
    return Promise.all(indicators.map(async (indicator) => ({ id: indicator.id, label: indicator.name, value: await this.measurements.measure(principal, indicator, filters), target: Number(indicator.target), unit: indicator.unit })));
  }

  async get(principal: AuthenticatedPrincipal, id: string) {
    const indicator = await this.prisma.indicator.findFirst({ where: { id, area: principal.area }, include: { project: true, sex: true } });
    if (!indicator) throw new NotFoundException("No se encontró el indicador.");
    return indicator;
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
  new_people: "Personas activas fuera del padrón inicial. Si se filtra por proyecto, fecha o ubicación, deben tener una participación activa que coincida.",
} as const;

function indicatorData(input: IndicatorWriteDto) {
  return { name: input.name, unit: input.unit, target: input.target, description: input.description || null, measurement: input.measurement, sexCatalogId: input.sexCatalogId || null, projectId: input.projectId || null, sortOrder: input.sortOrder };
}
