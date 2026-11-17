import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { RegistryRecordStatus, UserRole } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { RecordAccessPolicy } from "../../auth/record-access.policy.js";
import { AuditLogService } from "../common/audit-log.service.js";
import { personAccessWhere } from "../common/access-filters.js";
import type { GroupMembershipWriteDto, GroupOpinionWriteDto, GroupWriteDto, RegistryListQueryDto } from "../registry.dto.js";

@Injectable()
export class GroupsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditLogService, private readonly access: RecordAccessPolicy) {}

  listOpinions(principal: AuthenticatedPrincipal) {
    return this.prisma.groupOpinion.findMany({ where: { area: principal.area }, orderBy: [{ department: "asc" }, { name: "asc" }] });
  }

  async createOpinion(principal: AuthenticatedPrincipal, input: GroupOpinionWriteDto) {
    this.assertAdmin(principal);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const opinion = await tx.groupOpinion.create({ data: { area: principal.area, name: input.name, department: input.department || null, createdById: principal.id } });
        await this.audit.record(tx, principal, "group_opinion", opinion.id, "created", Object.keys(input));
        return opinion;
      });
    } catch (error) {
      if (isUnique(error)) throw new ConflictException("Ya existe un dictamen con ese nombre en este ámbito.");
      throw error;
    }
  }

  async list(principal: AuthenticatedPrincipal, query: RegistryListQueryDto) {
    const search = query.search.trim();
    const where = { AND: [
      { area: principal.area },
      ...(query.status === "active" ? [{ status: RegistryRecordStatus.active }] : query.status === "inactive" ? [{ status: RegistryRecordStatus.inactive }] : []),
      ...(query.projectId ? [{ projectId: query.projectId }] : []),
      ...(query.department ? [{ department: { contains: query.department, mode: "insensitive" as const } }] : []),
      ...(query.opinionId ? [{ opinionId: query.opinionId }] : []),
      ...(principal.role === UserRole.user ? [{ OR: [{ createdById: principal.id }, { assignments: { some: { userId: principal.id, area: principal.area } } }] }] : []),
      ...(search ? [{ OR: [{ name: { contains: search, mode: "insensitive" as const } }, { municipality: { contains: search, mode: "insensitive" as const } }, { department: { contains: search, mode: "insensitive" as const } }, { observations: { contains: search, mode: "insensitive" as const } }] }] : []),
    ] };
    const pageSize = 20;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.localGroup.findMany({ where, select: groupSelect, orderBy: [{ name: "asc" }], skip: (query.page - 1) * pageSize, take: pageSize }),
      this.prisma.localGroup.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize };
  }

  async get(principal: AuthenticatedPrincipal, id: string) {
    const group = await this.prisma.localGroup.findFirst({ where: { id, area: principal.area }, select: groupSelect });
    if (!group || !this.canRead(principal, group)) throw new NotFoundException("No se encontró el grupo entre tus registros autorizados.");
    return group;
  }

  async create(principal: AuthenticatedPrincipal, input: GroupWriteDto) {
    await this.validateRelations(principal, input);
    const assigneeIds = await this.validateAssignees(principal, input.assignedUserIds);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const group = await tx.localGroup.create({ data: { ...groupData(input), area: principal.area, createdById: principal.id }, select: groupSelect });
        if (assigneeIds.length) await tx.localGroupAssignment.createMany({ data: assigneeIds.map((userId) => ({ area: principal.area, groupId: group.id, userId })) });
        await this.audit.record(tx, principal, "local_group", group.id, "created", [...Object.keys(groupData(input)), ...(assigneeIds.length ? ["assignments"] : [])]);
        return tx.localGroup.findUniqueOrThrow({ where: { id: group.id }, select: groupSelect });
      });
    } catch (error) {
      if (isUnique(error)) throw new ConflictException("Ya existe un grupo con ese nombre en este ámbito.");
      throw error;
    }
  }

  async update(principal: AuthenticatedPrincipal, id: string, input: GroupWriteDto) {
    const current = await this.prisma.localGroup.findFirst({ where: { id, area: principal.area }, include: { assignments: true } });
    if (!current || !this.access.canEdit(principal, { area: current.area, createdById: current.createdById, assignedUserIds: current.assignments.map((item) => item.userId) })) throw new NotFoundException("No se encontró el grupo entre tus registros autorizados.");
    if (current.status === RegistryRecordStatus.inactive) throw new ForbiddenException("Un grupo inactivo conserva su historial y no se puede editar.");
    await this.validateRelations(principal, input);
    const assigneeIds = input.assignedUserIds === undefined ? undefined : await this.validateAssignees(principal, input.assignedUserIds);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.localGroup.update({ where: { id, area: principal.area }, data: { ...groupData(input), updatedById: principal.id } });
        if (assigneeIds) {
          await tx.localGroupAssignment.deleteMany({ where: { groupId: id, area: principal.area } });
          if (assigneeIds.length) await tx.localGroupAssignment.createMany({ data: assigneeIds.map((userId) => ({ area: principal.area, groupId: id, userId })) });
        }
        await this.audit.record(tx, principal, "local_group", id, "updated", [...Object.keys(groupData(input)), ...(assigneeIds ? ["assignments"] : [])]);
        return tx.localGroup.findUniqueOrThrow({ where: { id }, select: groupSelect });
      });
    } catch (error) {
      if (isUnique(error)) throw new ConflictException("Ya existe un grupo con ese nombre en este ámbito.");
      throw error;
    }
  }

  async setStatus(principal: AuthenticatedPrincipal, id: string, status: RegistryRecordStatus) {
    const group = await this.prisma.localGroup.findFirst({ where: { id, area: principal.area }, include: { assignments: true } });
    if (!group || !this.access.canEdit(principal, { area: group.area, createdById: group.createdById, assignedUserIds: group.assignments.map((item) => item.userId) })) throw new NotFoundException("No se encontró el grupo entre tus registros autorizados.");
    const next = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.localGroup.update({ where: { id, area: principal.area }, data: { status, updatedById: principal.id }, select: groupSelect });
      await this.audit.record(tx, principal, "local_group", id, status === RegistryRecordStatus.active ? "reactivated" : "deactivated", ["status"]);
      return updated;
    });
    return next;
  }

  async addMember(principal: AuthenticatedPrincipal, groupId: string, input: GroupMembershipWriteDto) {
    const group = await this.prisma.localGroup.findFirst({ where: { id: groupId, area: principal.area }, include: { assignments: true } });
    if (!group || !this.access.canEdit(principal, { area: group.area, createdById: group.createdById, assignedUserIds: group.assignments.map((item) => item.userId) })) throw new NotFoundException("No se encontró el grupo entre tus registros autorizados.");
    if (group.status !== RegistryRecordStatus.active) throw new ConflictException("No se pueden agregar miembros a un grupo inactivo.");
    const person = await this.prisma.person.findFirst({ where: { AND: [personAccessWhere(principal), { id: input.personId, area: principal.area }] }, select: { id: true } });
    if (!person) throw new NotFoundException("No se encontró la persona entre tus registros autorizados.");
    try {
      return await this.prisma.$transaction(async (tx) => {
        const member = await tx.localGroupMembership.create({ data: { area: principal.area, groupId, personId: person.id, nameInGroup: input.nameInGroup || null }, include: { person: { select: { personCode: true, firstNames: true, lastNames: true } } } });
        await this.audit.record(tx, principal, "local_group_membership", member.id, "created", ["groupId", "personId"]);
        return member;
      });
    } catch (error) {
      if (isUnique(error)) throw new ConflictException("La persona ya está asociada a un grupo o existe una membresía vigente.");
      throw error;
    }
  }

  async listMembers(principal: AuthenticatedPrincipal, groupId: string) {
    await this.get(principal, groupId);
    return this.prisma.localGroupMembership.findMany({ where: { groupId, area: principal.area, status: RegistryRecordStatus.active, person: { is: personAccessWhere(principal) } }, select: { id: true, nameInGroup: true, createdAt: true, person: { select: { id: true, personCode: true, firstNames: true, lastNames: true, nationalId: true, birthDate: true, importedMembership: { select: { id: true } }, sex: { select: { name: true } }, organization: true, jobRole: true, _count: { select: { participations: { where: { area: principal.area, status: "active" } } } } } } }, orderBy: [{ person: { lastNames: "asc" } }, { person: { firstNames: "asc" } }] });
  }

  async removeMember(principal: AuthenticatedPrincipal, groupId: string, memberId: string) {
    const group = await this.prisma.localGroup.findFirst({ where: { id: groupId, area: principal.area }, include: { assignments: true } });
    if (!group || !this.access.canEdit(principal, { area: group.area, createdById: group.createdById, assignedUserIds: group.assignments.map((item) => item.userId) })) throw new NotFoundException("No se encontró el grupo entre tus registros autorizados.");
    const member = await this.prisma.localGroupMembership.findFirst({ where: { id: memberId, groupId, area: principal.area, status: RegistryRecordStatus.active } });
    if (!member) throw new NotFoundException("No se encontró la membresía activa.");
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.localGroupMembership.update({ where: { id: memberId }, data: { status: RegistryRecordStatus.inactive } });
      await this.audit.record(tx, principal, "local_group_membership", memberId, "deactivated", ["status"]);
      return updated;
    });
  }

  private async validateRelations(principal: AuthenticatedPrincipal, input: GroupWriteDto) {
    if (input.projectId && !await this.prisma.project.findFirst({ where: { id: input.projectId, area: principal.area }, select: { id: true } })) throw new ConflictException("El proyecto seleccionado no pertenece a este ámbito.");
    if (input.opinionId && !await this.prisma.groupOpinion.findFirst({ where: { id: input.opinionId, area: principal.area }, select: { id: true } })) throw new ConflictException("El dictamen seleccionado no pertenece a este ámbito.");
  }

  private async validateAssignees(principal: AuthenticatedPrincipal, ids?: string[]) {
    const uniqueIds = [...new Set(ids ?? [])];
    if (!uniqueIds.length) return uniqueIds;
    this.assertAdmin(principal);
    const users = await this.prisma.user.findMany({ where: { id: { in: uniqueIds }, area: principal.area, role: UserRole.user, isActive: true }, select: { id: true } });
    if (users.length !== uniqueIds.length) throw new ConflictException("Una o más cuentas asignadas no están habilitadas en este ámbito.");
    return uniqueIds;
  }

  private canRead(principal: AuthenticatedPrincipal, group: { area: typeof principal.area; createdById: string; assignments: { userId: string }[] }) {
    return this.access.canRead(principal, { area: group.area, createdById: group.createdById, assignedUserIds: group.assignments.map((item) => item.userId) });
  }

  private assertAdmin(principal: AuthenticatedPrincipal) {
    if (principal.role !== UserRole.administrador) throw new ForbiddenException("Sólo un administrador puede gestionar los dictámenes.");
  }
}

const groupSelect = {
  id: true, area: true, name: true, projectId: true, project: { select: { name: true, code: true } },
  opinionId: true, opinion: { select: { name: true } }, department: true, municipality: true, village: true,
  hamlet: true, community: true, observations: true, status: true, createdById: true, createdAt: true,
  updatedAt: true, assignments: { select: { userId: true } }, _count: { select: { members: true } },
} as const;

function groupData(input: GroupWriteDto) {
  const { assignedUserIds: _ids, ...data } = input;
  return { ...data, projectId: data.projectId || null, opinionId: data.opinionId || null, department: data.department || null, municipality: data.municipality || null, village: data.village || null, hamlet: data.hamlet || null, community: data.community || null, observations: data.observations || null };
}

function isUnique(error: unknown): boolean { return typeof error === "object" && error !== null && "code" in error && error.code === "P2002"; }
