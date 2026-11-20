import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ProjectStatus } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { AuditLogService } from "../common/audit-log.service.js";
import { activityAccessWhere, dateValue, isUniqueViolation } from "../common/access-filters.js";
import type { ProjectWriteDto, RegistryListQueryDto } from "../registry.dto.js";

const projectSelect = {
  id: true, area: true, name: true, code: true, implementingOrganization: true, donor: true,
  startDate: true, endDate: true, generalObjective: true, targetPopulation: true,
  geographicCoverage: true, monitoringLead: true, status: true, closedAt: true,
  createdById: true, createdAt: true, updatedAt: true,
} as const;

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditLogService) {}

  async list(principal: AuthenticatedPrincipal, query: RegistryListQueryDto) {
    const search = query.search.trim();
    const where = {
      area: principal.area,
      ...(principal.role === "user" ? { status: ProjectStatus.active } : {}),
      ...(query.status === "active" ? { status: ProjectStatus.active } : {}),
      ...(query.status === "inactive" && (principal.role === "administrador" || principal.generalAnalysis) ? { status: ProjectStatus.closed } : {}),
      ...(search ? { OR: [
        { name: { contains: search, mode: "insensitive" as const } },
        { code: { contains: search, mode: "insensitive" as const } },
        { implementingOrganization: { contains: search, mode: "insensitive" as const } },
      ] } : {}),
    };
    const pageSize = 20;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.project.findMany({ where, select: projectSelect, orderBy: [{ status: "asc" }, { startDate: "desc" }, { name: "asc" }], skip: (query.page - 1) * pageSize, take: pageSize }),
      this.prisma.project.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize };
  }

  options(principal: AuthenticatedPrincipal) {
    return this.prisma.project.findMany({
      where: { area: principal.area, status: ProjectStatus.active },
      select: { id: true, name: true, code: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
  }

  async get(principal: AuthenticatedPrincipal, id: string) {
    const project = await this.prisma.project.findFirst({ where: { id, area: principal.area }, select: {
      ...projectSelect,
      activities: { where: activityAccessWhere(principal), select: { id: true, activityCode: true, activityDate: true, type: { select: { name: true } }, leadTechnician: true }, orderBy: [{ activityDate: "desc" }, { activityCode: "asc" }], take: 50 },
      _count: { select: { activities: { where: activityAccessWhere(principal) } } },
    } });
    if (!project || (principal.role === "user" && project.status !== ProjectStatus.active)) {
      throw new NotFoundException("No se encontró el proyecto en tu ámbito.");
    }
    return project;
  }

  async create(principal: AuthenticatedPrincipal, input: ProjectWriteDto) {
    const closed = input.status === ProjectStatus.closed;
    if (closed) this.assertAdmin(principal);
    this.validateDates(input.startDate, input.endDate);
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (!closed) {
          const existing = await tx.project.findFirst({
            where: {
              area: principal.area,
              status: ProjectStatus.active,
              name: { equals: input.name, mode: "insensitive" },
              implementingOrganization: { equals: input.implementingOrganization, mode: "insensitive" },
            },
            select: { id: true },
          });
          if (existing) throw new ConflictException("Ya existe un proyecto activo con ese nombre y organización. Búscalo en Proyectos para reutilizarlo.");
        }
        const project = await tx.project.create({
          data: {
            area: principal.area,
            name: input.name,
            code: input.code || null,
            implementingOrganization: input.implementingOrganization,
            donor: input.donor || null,
            startDate: dateValue(input.startDate)!,
            endDate: dateValue(input.endDate),
            generalObjective: input.generalObjective || null,
            targetPopulation: input.targetPopulation || null,
            geographicCoverage: input.geographicCoverage || null,
            monitoringLead: input.monitoringLead || null,
            ...(input.status === "closed" ? { status: ProjectStatus.closed, closedAt: new Date() } : {}),
            createdById: principal.id,
          },
          select: projectSelect,
        });
        await this.audit.record(tx, principal, "project", project.id, "created", Object.keys(input));
        return project;
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException("Ya existe un proyecto con ese código en tu ámbito.");
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2034") {
        throw new ConflictException("Otro registro se guardó al mismo tiempo. Revisa el listado de proyectos y vuelve a intentarlo.");
      }
      throw error;
    }
  }

  async update(principal: AuthenticatedPrincipal, id: string, input: ProjectWriteDto) {
    this.assertAdmin(principal);
    const current = await this.prisma.project.findFirst({ where: { id, area: principal.area } });
    if (!current) throw new NotFoundException("No se encontró el proyecto en tu ámbito.");
    if (current.status === ProjectStatus.closed) throw new ForbiddenException("Un proyecto cerrado conserva su historial y no puede editarse.");
    this.validateDates(input.startDate, input.endDate);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const project = await tx.project.update({
          where: { id, area: principal.area },
          data: {
            name: input.name,
            code: input.code || null,
            implementingOrganization: input.implementingOrganization,
            donor: input.donor || null,
            startDate: dateValue(input.startDate)!,
            endDate: dateValue(input.endDate),
            generalObjective: input.generalObjective || null,
            targetPopulation: input.targetPopulation || null,
            geographicCoverage: input.geographicCoverage || null,
            monitoringLead: input.monitoringLead || null,
            ...(input.status === "closed" ? { status: ProjectStatus.closed, closedAt: new Date() } : {}),
            updatedById: principal.id,
          },
          select: projectSelect,
        });
        await this.audit.record(tx, principal, "project", project.id, "updated", Object.keys(input));
        return project;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException("Ya existe un proyecto con ese código en tu ámbito.");
      throw error;
    }
  }

  async close(principal: AuthenticatedPrincipal, id: string) {
    this.assertAdmin(principal);
    const current = await this.prisma.project.findFirst({ where: { id, area: principal.area } });
    if (!current) throw new NotFoundException("No se encontró el proyecto en tu ámbito.");
    if (current.status === ProjectStatus.closed) return this.get(principal, id);
    return this.prisma.$transaction(async (tx) => {
      const project = await tx.project.update({
        where: { id, area: principal.area },
        data: { status: ProjectStatus.closed, closedAt: new Date(), updatedById: principal.id },
        select: projectSelect,
      });
      await this.audit.record(tx, principal, "project", project.id, "closed", ["status", "closedAt"]);
      return project;
    });
  }

  private assertAdmin(principal: AuthenticatedPrincipal) {
    if (principal.role !== "administrador") throw new ForbiddenException("Sólo el administrador del ámbito puede gestionar proyectos.");
  }

  private validateDates(start: string, end?: string) {
    if (end && end.slice(0, 10) < start.slice(0, 10)) throw new ConflictException("La fecha de finalización debe ser igual o posterior al inicio.");
  }
}
