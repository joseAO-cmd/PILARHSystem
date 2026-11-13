import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { AuditLogService } from "../common/audit-log.service.js";
import { isUniqueViolation } from "../common/access-filters.js";
import type { CatalogListQueryDto, CatalogWriteDto } from "../registry.dto.js";

const catalogSelect = { id: true, area: true, type: true, name: true, value: true, sortOrder: true, isActive: true, createdAt: true, updatedAt: true } as const;

@Injectable()
export class CatalogsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditLogService) {}

  async list(principal: AuthenticatedPrincipal, query: CatalogListQueryDto) {
    const search = query.search.trim();
    return this.prisma.catalogItem.findMany({
      where: {
        area: principal.area,
        ...(principal.role === "user" ? { isActive: true } : {}),
        ...(query.type ? { type: query.type } : {}),
        ...(search ? { name: { contains: search, mode: "insensitive" } } : {}),
      },
      select: catalogSelect,
      orderBy: [{ type: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    });
  }

  async create(principal: AuthenticatedPrincipal, input: CatalogWriteDto) {
    this.assertAdmin(principal);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const item = await tx.catalogItem.create({
          data: { area: principal.area, type: input.type, name: input.name, value: input.value || null, sortOrder: input.sortOrder, createdById: principal.id },
          select: catalogSelect,
        });
        await this.audit.record(tx, principal, "catalog_item", item.id, "created", Object.keys(input));
        return item;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException("Ya existe una opción con ese nombre para esta categoría y ámbito.");
      throw error;
    }
  }

  async update(principal: AuthenticatedPrincipal, id: string, input: CatalogWriteDto) {
    this.assertAdmin(principal);
    const current = await this.prisma.catalogItem.findFirst({ where: { id, area: principal.area } });
    if (!current) throw new NotFoundException("No se encontró la opción en tu ámbito.");
    if (current.type !== input.type) throw new ForbiddenException("No se puede cambiar la categoría de una opción ya creada.");
    try {
      return await this.prisma.$transaction(async (tx) => {
        const item = await tx.catalogItem.update({ where: { id, area: principal.area }, data: { name: input.name, value: input.value || null, sortOrder: input.sortOrder }, select: catalogSelect });
        await this.audit.record(tx, principal, "catalog_item", item.id, "updated", ["name", "value", "sortOrder"]);
        return item;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException("Ya existe una opción con ese nombre para esta categoría y ámbito.");
      throw error;
    }
  }

  async setActive(principal: AuthenticatedPrincipal, id: string, isActive: boolean) {
    this.assertAdmin(principal);
    const current = await this.prisma.catalogItem.findFirst({ where: { id, area: principal.area } });
    if (!current) throw new NotFoundException("No se encontró la opción en tu ámbito.");
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.catalogItem.update({ where: { id, area: principal.area }, data: { isActive }, select: catalogSelect });
      await this.audit.record(tx, principal, "catalog_item", id, isActive ? "activated" : "deactivated", ["isActive"]);
      return item;
    });
  }

  private assertAdmin(principal: AuthenticatedPrincipal) {
    if (principal.role !== "administrador") throw new ForbiddenException("Sólo el administrador del ámbito puede gestionar catálogos.");
  }
}
