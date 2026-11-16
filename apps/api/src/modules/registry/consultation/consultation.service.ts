import { ConflictException, Injectable } from "@nestjs/common";
import { ActivityStatus, ParticipationStatus, RegistryRecordStatus } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { activityAccessWhere, personAccessWhere } from "../common/access-filters.js";
import type { ConsultationQueryDto } from "../registry.dto.js";

@Injectable()
export class ConsultationService {
  constructor(private readonly prisma: PrismaService) {}

  async list(principal: AuthenticatedPrincipal, query: ConsultationQueryDto) {
    if (query.startDate && query.endDate && query.startDate.slice(0, 10) > query.endDate.slice(0, 10)) throw new ConflictException("La fecha inicial no puede ser posterior a la fecha final.");
    const search = query.search.trim();
    const start = query.startDate ? new Date(`${query.startDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const end = query.endDate ? new Date(`${query.endDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const dateFilter = start || end ? { gte: start, lte: end } : undefined;
    const location = { ...(query.department ? { department: { contains: query.department, mode: "insensitive" as const } } : {}), ...(query.municipality ? { municipality: { contains: query.municipality, mode: "insensitive" as const } } : {}) };
    const pageSize = 20;
    const direction = query.sortDirection;
    let items: unknown[] = [];
    let total = 0;

    if (query.entity === "activities") {
      const where = { AND: [activityAccessWhere(principal), { area: principal.area }, ...(query.projectId ? [{ projectId: query.projectId }] : []), ...(query.status === "active" ? [{ status: ActivityStatus.active }] : query.status === "inactive" ? [{ status: ActivityStatus.cancelled }] : []), ...(dateFilter ? [{ activityDate: dateFilter }] : []), ...(Object.keys(location).length ? [location] : []), ...(search ? [{ OR: [{ activityCode: { contains: search, mode: "insensitive" as const } }, { topic: { contains: search, mode: "insensitive" as const } }, { leadTechnician: { contains: search, mode: "insensitive" as const } }, { fieldTechnicians: { has: search } }] }] : [])] };
      [items, total] = await this.prisma.$transaction([
        this.prisma.activity.findMany({ where, select: { id: true, activityCode: true, activityDate: true, topic: true, leadTechnician: true, fieldTechnicians: true, department: true, municipality: true, status: true, project: { select: { name: true } } }, orderBy: query.sortBy === "code" ? [{ activityCode: direction }] : query.sortBy === "name" ? [{ topic: direction }, { activityCode: "asc" }] : [{ activityDate: direction }, { activityCode: "asc" }], skip: (query.page - 1) * pageSize, take: pageSize }),
        this.prisma.activity.count({ where }),
      ]);
    } else if (query.entity === "people") {
      const where = { AND: [personAccessWhere(principal), { area: principal.area }, ...(dateFilter ? [{ createdAt: dateFilter }] : []), ...(query.status === "active" ? [{ status: "active" as const }] : query.status === "inactive" ? [{ status: "inactive" as const }] : []), ...(Object.keys(location).length ? [location] : []), ...(search ? [{ OR: [{ personCode: { contains: search, mode: "insensitive" as const } }, { firstNames: { contains: search, mode: "insensitive" as const } }, { lastNames: { contains: search, mode: "insensitive" as const } }, { nationalId: { contains: search, mode: "insensitive" as const } }, { organization: { contains: search, mode: "insensitive" as const } }] }] : [])] };
      [items, total] = await this.prisma.$transaction([
        this.prisma.person.findMany({ where, select: { id: true, personCode: true, firstNames: true, lastNames: true, organization: true, department: true, municipality: true, status: true }, orderBy: query.sortBy === "code" ? { personCode: direction } : [{ lastNames: direction }, { firstNames: direction }], skip: (query.page - 1) * pageSize, take: pageSize }),
        this.prisma.person.count({ where }),
      ]);
    } else if (query.entity === "groups") {
      const where = { AND: [{ area: principal.area }, ...(principal.role === "user" ? [{ OR: [{ createdById: principal.id }, { assignments: { some: { userId: principal.id, area: principal.area } } }] }] : []), ...(query.projectId ? [{ projectId: query.projectId }] : []), ...(dateFilter ? [{ createdAt: dateFilter }] : []), ...(query.status === "active" ? [{ status: RegistryRecordStatus.active }] : query.status === "inactive" ? [{ status: RegistryRecordStatus.inactive }] : []), ...(Object.keys(location).length ? [location] : []), ...(search ? [{ OR: [{ name: { contains: search, mode: "insensitive" as const } }, { department: { contains: search, mode: "insensitive" as const } }, { municipality: { contains: search, mode: "insensitive" as const } }] }] : [])] };
      [items, total] = await this.prisma.$transaction([
        this.prisma.localGroup.findMany({ where, select: { id: true, name: true, department: true, municipality: true, status: true, project: { select: { name: true } }, _count: { select: { members: true } } }, orderBy: query.sortBy === "date" ? { createdAt: direction } : { name: direction }, skip: (query.page - 1) * pageSize, take: pageSize }),
        this.prisma.localGroup.count({ where }),
      ]);
    } else if (query.entity === "participations") {
      const activityWhere = { AND: [activityAccessWhere(principal), { area: principal.area }, ...(query.activityId ? [{ id: query.activityId }] : []), ...(query.projectId ? [{ projectId: query.projectId }] : []), ...(Object.keys(location).length ? [location] : [])] };
      const where = {
        AND: [
          { area: principal.area, activity: activityWhere, ...(principal.role === "user" ? { createdById: principal.id } : {}) },
          ...(dateFilter ? [{ participationDate: dateFilter }] : []),
          ...(query.status === "active" ? [{ status: ParticipationStatus.active }] : query.status === "inactive" ? [{ status: ParticipationStatus.cancelled }] : []),
          ...(search ? [{ OR: [
            { participationCode: { contains: search, mode: "insensitive" as const } },
            { person: { firstNames: { contains: search, mode: "insensitive" as const } } },
            { person: { lastNames: { contains: search, mode: "insensitive" as const } } },
            { activity: { activityCode: { contains: search, mode: "insensitive" as const } } },
          ] }] : []),
        ],
      };
      [items, total] = await this.prisma.$transaction([
        this.prisma.participation.findMany({ where, select: { id: true, participationCode: true, participationDate: true, attended: true, status: true, activity: { select: { id: true, activityCode: true, topic: true } }, person: { select: { personCode: true, firstNames: true, lastNames: true } } }, orderBy: query.sortBy === "code" ? { participationCode: direction } : query.sortBy === "name" ? { person: { lastNames: direction } } : { participationDate: direction }, skip: (query.page - 1) * pageSize, take: pageSize }),
        this.prisma.participation.count({ where }),
      ]);
    } else {
      const activityWhere = { AND: [activityAccessWhere(principal), { area: principal.area }, ...(query.projectId ? [{ projectId: query.projectId }] : []), ...(Object.keys(location).length ? [location] : [])] };
      const where = { AND: [{ area: principal.area, activity: activityWhere }, ...(dateFilter ? [{ createdAt: dateFilter }] : []), ...(query.status === "active" ? [{ isVoided: false }] : query.status === "inactive" ? [{ isVoided: true }] : []), ...(search ? [{ OR: [{ name: { contains: search, mode: "insensitive" as const } }, { type: { contains: search, mode: "insensitive" as const } }, { activity: { activityCode: { contains: search, mode: "insensitive" as const } } }] }] : [])] };
      [items, total] = await this.prisma.$transaction([
        this.prisma.evidence.findMany({ where, select: { id: true, name: true, type: true, reviewStatus: true, isVoided: true, createdAt: true, activity: { select: { id: true, activityCode: true, topic: true } } }, orderBy: query.sortBy === "name" ? { name: direction } : query.sortBy === "code" ? { activity: { activityCode: direction } } : { createdAt: direction }, skip: (query.page - 1) * pageSize, take: pageSize }),
        this.prisma.evidence.count({ where }),
      ]);
    }

    return { items, total, page: query.page, pageSize, entity: query.entity, filters: { search: query.search || null, projectId: query.projectId ?? null, startDate: query.startDate ?? null, endDate: query.endDate ?? null, department: query.department ?? null, municipality: query.municipality ?? null, status: query.status } };
  }
}
