import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, RegistryRecordStatus, UserRole } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { SpreadsheetUpload } from "../../../infrastructure/files/spreadsheet-column.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { RecordAccessPolicy } from "../../auth/record-access.policy.js";
import { AuditLogService } from "../common/audit-log.service.js";
import { opaqueCode, personAccessWhere } from "../common/access-filters.js";
import { groupMemberWhere } from "../common/group-member-filter.js";
import type { GroupMembershipWriteDto, GroupOpinionWriteDto, GroupWriteDto, RegistryListQueryDto } from "../registry.dto.js";
import { readGroupPeople } from "./group-person-import.js";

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
        await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(hashtext(${`group-opinion:${principal.area}`}))`;
        const name = input.name.trim().replace(/\s+/g, " ");
        const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
        const existing = await tx.groupOpinion.findMany({ where: { area: principal.area }, select: { name: true } });
        if (existing.some((row) => normalize(row.name) === normalize(name))) {
          throw new ConflictException("Ya existe un grupo por dictamen con ese nombre.");
        }
        const opinion = await tx.groupOpinion.create({ data: { area: principal.area, name, department: input.department || null, createdById: principal.id } });
        await this.audit.record(tx, principal, "group_opinion", opinion.id, "created", Object.keys(input));
        return opinion;
      });
    } catch (error) {
      if (isUnique(error)) throw new ConflictException("Ya existe un dictamen con ese nombre en este ámbito.");
      throw error;
    }
  }

  async updateOpinion(principal: AuthenticatedPrincipal, id: string, input: GroupOpinionWriteDto) {
    this.assertAdmin(principal);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(hashtext(${`group-opinion:${principal.area}`}))`;
      const normalize = (value: string) => value.trim().replace(/\s+/g, " ");
      const name = normalize(input.name);
      const opinions = await tx.groupOpinion.findMany({ where: { area: principal.area }, select: { id: true, name: true } });
      if (!opinions.some((item) => item.id === id)) throw new NotFoundException("No se encontró el dictamen.");
      if (opinions.some((item) => item.id !== id && normalize(item.name).toLowerCase() === name.toLowerCase())) {
        throw new ConflictException("Ya existe un grupo por dictamen con ese nombre.");
      }
      const opinion = await tx.groupOpinion.update({ where: { id, area: principal.area }, data: { name, department: input.department || null } });
      await this.audit.record(tx, principal, "group_opinion", id, "updated", Object.keys(input));
      return opinion;
    });
  }

  async removeOpinion(principal: AuthenticatedPrincipal, id: string) {
    this.assertAdmin(principal);
    return this.prisma.$transaction(async (tx) => {
      const opinion = await tx.groupOpinion.findFirst({ where: { id, area: principal.area }, select: { id: true } });
      if (!opinion) throw new NotFoundException("No se encontró el dictamen.");
      await tx.localGroup.updateMany({ where: { area: principal.area, opinionId: id }, data: { opinionId: null } });
      await tx.groupOpinion.delete({ where: { id, area: principal.area } });
      await this.audit.record(tx, principal, "group_opinion", id, "deleted", ["opinionId"]);
      return { id };
    });
  }

  async list(principal: AuthenticatedPrincipal, query: RegistryListQueryDto) {
    const search = query.search.trim();
    const where = { AND: [
      { area: principal.area },
      ...(query.status === "active" ? [{ status: RegistryRecordStatus.active }] : query.status === "inactive" ? [{ status: RegistryRecordStatus.inactive }] : []),
      ...(query.projectId ? [{ projectId: query.projectId }] : []),
      ...(query.department ? [{ department: { contains: query.department, mode: "insensitive" as const } }] : []),
      ...(query.opinionId ? [{ opinionId: query.opinionId }] : []),
      ...(principal.role === UserRole.user && principal.area !== "CADE" ? [{ OR: [{ createdById: principal.id }, { assignments: { some: { userId: principal.id, area: principal.area } } }] }] : []),
      ...(search ? [{ OR: [{ name: { contains: search, mode: "insensitive" as const } }, { municipality: { contains: search, mode: "insensitive" as const } }, { department: { contains: search, mode: "insensitive" as const } }, { observations: { contains: search, mode: "insensitive" as const } }] }] : []),
    ] };
    const pageSize = 20;
    const [items, total, emptyOpinions] = await this.prisma.$transaction([
      this.prisma.localGroup.findMany({ where, select: groupSelect, orderBy: [{ name: "asc" }], skip: (query.page - 1) * pageSize, take: pageSize }),
      this.prisma.localGroup.count({ where }),
      this.prisma.groupOpinion.findMany({
        where: {
          area: principal.area, groups: { none: {} },
          ...(query.status !== "all" || query.projectId ? { id: { in: [] } } : {}),
          ...(query.opinionId ? { AND: [{ id: query.opinionId }] } : {}),
          ...(search ? { name: { contains: search, mode: "insensitive" } } : {}),
          ...(query.department ? { department: { contains: query.department, mode: "insensitive" } } : {}),
        },
        select: { id: true, name: true, department: true },
        orderBy: { name: "asc" },
      }),
    ]);
    const counted = await Promise.all(items.map(async (group) => ({
      ...group,
      _count: { members: await this.prisma.person.count({ where: groupMemberWhere(principal, group) }) },
    })));
    return { items: counted, emptyOpinions: query.page === 1 ? emptyOpinions : [], total, page: query.page, pageSize };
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

  async importOptions(principal: AuthenticatedPrincipal) {
    const groups = await this.prisma.localGroup.findMany({
      where: { area: principal.area, status: RegistryRecordStatus.active },
      select: { id: true, name: true, area: true, createdById: true, assignments: { select: { userId: true } } },
    });
    return groups
      .filter((group) => this.access.canEdit(principal, {
        area: group.area, createdById: group.createdById, assignedUserIds: group.assignments.map((item) => item.userId),
      }))
      .map(({ id, name }) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "es-HN"));
  }

  async importPeople(principal: AuthenticatedPrincipal, groupId: string, names?: SpreadsheetUpload, documents?: SpreadsheetUpload) {
    const people = readGroupPeople(names, documents);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const area = principal.area;
        await tx.$queryRaw`SELECT id FROM local_groups WHERE id = ${groupId}::uuid AND area = ${area}::program_area FOR UPDATE`;
        const group = await tx.localGroup.findFirst({ where: { id: groupId, area }, select: groupSelect });
        if (!group || !this.access.canEdit(principal, {
          area, createdById: group.createdById, assignedUserIds: group.assignments.map((item) => item.userId),
        })) throw new NotFoundException("No se encontró el grupo entre tus registros autorizados.");
        if (group.status !== RegistryRecordStatus.active) throw new ConflictException("No se pueden agregar personas a un grupo inactivo.");

        const existing = await tx.$queryRaw<Array<{ nationalId: string }>>`
          SELECT regexp_replace(national_id, '[[:space:]-]', '', 'g') AS "nationalId"
          FROM people
          WHERE area = ${area}::program_area
            AND regexp_replace(national_id, '[[:space:]-]', '', 'g') IN (${Prisma.join(people.map((person) => person.nationalId))})
        `;
        if (existing.length) {
          const registered = new Set(existing.map((person) => person.nationalId));
          const firstDuplicate = people.find((person) => registered.has(person.nationalId));
          throw new ConflictException(`Fila ${firstDuplicate?.row} del archivo de DNI: el documento ya está registrado en este ámbito.`);
        }
        const created = await tx.person.createManyAndReturn({
          data: people.map(({ firstNames, lastNames, nationalId }) => ({
            area, createdById: principal.id, personCode: opaqueCode("P"), firstNames, lastNames, nationalId,
            organization: group.name, department: group.department, municipality: group.municipality,
            village: group.village, hamlet: group.hamlet, community: group.community,
            observations: "persona nueva, agregadas bajo documento",
          })),
          select: { id: true },
        });
        await tx.localGroupMembership.createMany({
          data: created.map((person) => ({ area, groupId, personId: person.id })),
        });
        await tx.auditLog.createMany({
          data: created.map((person) => ({
            area, actorId: principal.id, entityType: "person", entityId: person.id, action: "created",
            fields: ["firstNames", "lastNames", "nationalId", "organization", "location", "observations", "localGroupMembership"],
          })),
        });
        await this.audit.record(tx, principal, "local_group", groupId, "members_imported", ["members"]);
        return { imported: created.length };
      }, { timeout: 15000 });
    } catch (error) {
      if (isUnique(error)) throw new ConflictException("Un DNI del lote ya está registrado. Revisa los documentos y vuelve a intentarlo.");
      throw error;
    }
  }

  async listMembers(principal: AuthenticatedPrincipal, groupId: string) {
    const group = await this.get(principal, groupId);
    const people = await this.prisma.person.findMany({
      where: groupMemberWhere(principal, group),
      select: {
        id: true, personCode: true, firstNames: true, lastNames: true, nationalId: true,
        birthDate: true, organization: true, jobRole: true,
        importedMembership: { select: { id: true, memberName: true } },
        sex: { select: { name: true } },
        localGroupMembership: { where: { groupId, status: RegistryRecordStatus.active }, select: { id: true, nameInGroup: true } },
        _count: { select: { participations: { where: { area: principal.area, status: "active", ...(principal.role === UserRole.user ? { createdById: principal.id } : {}) } } } },
      },
      orderBy: [{ lastNames: "asc" }, { firstNames: "asc" }],
    });
    return people.map(({ localGroupMembership, ...person }) => ({
      id: localGroupMembership[0]?.id ?? person.id,
      canDeactivate: localGroupMembership.length > 0,
      nameInGroup: localGroupMembership[0]?.nameInGroup ?? person.importedMembership?.memberName ?? null,
      person,
    }));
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
    return principal.area === "CADE" && group.area === principal.area || this.access.canRead(principal, { area: group.area, createdById: group.createdById, assignedUserIds: group.assignments.map((item) => item.userId) });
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
