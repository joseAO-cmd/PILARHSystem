import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PsdelPrismaService } from "../../../infrastructure/database/psdel-prisma.service.js";
import type { Prisma } from "../../../generated/psdel/client.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { dateValue, isUniqueViolation } from "../../registry/common/access-filters.js";
import type { ProjectWriteDto, RegistryListQueryDto } from "../../registry/registry.dto.js";
import { isCalendarDate } from "../monitoring/monitoring-validation.js";
import { assertExtrasAccess, extraActivityScope } from "./extras-access.js";

const projectNotFound = () => new NotFoundException("No se encontró el proyecto extra entre tus registros autorizados.");
const pageSize = 20;

@Injectable()
export class ExtraProjectsService {
  constructor(private readonly db: PsdelPrismaService) {}

  private authorize(user: AuthenticatedPrincipal, admin = false) {
    assertExtrasAccess(user);
    this.db.assertConfigured();
    if (admin && user.role !== "administrador") throw new ForbiddenException("Sólo el coordinador de PSDEL puede editar o cerrar proyectos extras.");
  }

  async list(user: AuthenticatedPrincipal, query: RegistryListQueryDto) {
    this.authorize(user);
    const search = query.search.trim();
    const where: Prisma.ExtraProjectWhereInput = {
      ...(user.role !== "administrador" || query.status === "active" ? { status: "active" } : query.status === "inactive" ? { status: "closed" } : {}),
      ...(search ? { OR: [
        { name: { contains: search, mode: "insensitive" } },
        { code: { contains: search, mode: "insensitive" } },
        { implementingOrganization: { contains: search, mode: "insensitive" } },
      ] } : {}),
    };
    const [rows, total] = await this.db.$transaction([
      this.db.extraProject.findMany({ where, orderBy: [{ status: "asc" }, { startDate: "desc" }, { name: "asc" }, { id: "asc" }],
        skip: (query.page - 1) * pageSize, take: pageSize }),
      this.db.extraProject.count({ where }),
    ]);
    return { items: rows.map((row) => ({ ...row, area: user.area })), total, page: query.page, pageSize };
  }

  options(user: AuthenticatedPrincipal) {
    this.authorize(user);
    return this.db.extraProject.findMany({ where: { status: "active" }, select: { id: true, name: true, code: true }, orderBy: [{ name: "asc" }, { id: "asc" }] });
  }

  async get(user: AuthenticatedPrincipal, id: string) {
    this.authorize(user);
    const where = extraActivityScope(user);
    const row = await this.db.extraProject.findFirst({
      where: { id, ...(user.role === "administrador" ? {} : { status: "active" }) },
      include: {
        activities: { where, select: { id: true, activityCode: true, activityDate: true, typeCatalogId: true, leadTechnician: true },
          orderBy: [{ activityDate: "desc" }, { activityCode: "asc" }], take: 50 },
        _count: { select: { activities: { where } } },
      },
    });
    if (!row) throw projectNotFound();
    const ids = row.activities.flatMap(({ typeCatalogId }) => typeCatalogId ? [typeCatalogId] : []);
    const types = await this.db.monitoringRecord.findMany({ where: { id: { in: ids }, kind: "catalog" }, select: { id: true, data: true } });
    const names = new Map(types.map(({ id: typeId, data }) => [typeId, String((data as { label?: string }).label ?? "")]));
    return { ...row, area: user.area, activities: row.activities.map(({ typeCatalogId, ...activity }) => ({
      ...activity, type: typeCatalogId && names.has(typeCatalogId) ? { name: names.get(typeCatalogId) } : null,
    })) };
  }

  async save(user: AuthenticatedPrincipal, input: ProjectWriteDto, id?: string) {
    this.authorize(user, Boolean(id) || input.status === "closed");
    if (!isCalendarDate(input.startDate.slice(0, 10)) || input.endDate && !isCalendarDate(input.endDate.slice(0, 10))) {
      throw new ConflictException("Revisa las fechas del proyecto extra.");
    }
    const startDate = dateValue(input.startDate)!;
    const endDate = dateValue(input.endDate) ?? null;
    if (endDate && endDate < startDate) throw new ConflictException("La fecha de finalización debe ser igual o posterior al inicio.");
    const status = input.status ?? "active";
    const data = { name: input.name, code: input.code || null, implementingOrganization: input.implementingOrganization,
      donor: input.donor || null, startDate, endDate, generalObjective: input.generalObjective || null,
      targetPopulation: input.targetPopulation || null, geographicCoverage: input.geographicCoverage || null,
      monitoringLead: input.monitoringLead || null, status, closedAt: status === "closed" ? new Date() : null };
    try {
      return await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(161610572, 20261119)`;
        if (id) {
          const current = await tx.extraProject.findUnique({ where: { id } });
          if (!current) throw projectNotFound();
          if (current.status === "closed") throw new ConflictException("El proyecto extra ya está cerrado.");
        }
        if (status === "active" && await tx.extraProject.findFirst({ where: {
          ...(id ? { id: { not: id } } : {}), status, name: { equals: input.name, mode: "insensitive" },
          implementingOrganization: { equals: input.implementingOrganization, mode: "insensitive" },
        }, select: { id: true } })) throw new ConflictException("Ya existe un proyecto extra activo con ese nombre y organización.");
        const row = id ? await tx.extraProject.update({ where: { id }, data })
          : await tx.extraProject.create({ data: { ...data, createdById: user.id } });
        await tx.psdelAuditLog.create({ data: { actorId: user.id, action: id ? "update" : "create", entity: "extra-project", entityId: row.id } });
        return { ...row, area: user.area };
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException("Ya existe un proyecto extra con ese código institucional.");
      throw error;
    }
  }

  async close(user: AuthenticatedPrincipal, id: string) {
    this.authorize(user, true);
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(161610572, 20261119)`;
      const changed = await tx.extraProject.updateMany({ where: { id, status: "active" }, data: { status: "closed", closedAt: new Date() } });
      if (!changed.count && !await tx.extraProject.findUnique({ where: { id }, select: { id: true } })) throw projectNotFound();
      if (changed.count) await tx.psdelAuditLog.create({ data: { actorId: user.id, action: "close", entity: "extra-project", entityId: id } });
    });
    return this.get(user, id);
  }
}

