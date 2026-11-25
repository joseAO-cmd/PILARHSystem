import { ConflictException, ForbiddenException, Injectable } from "@nestjs/common";
import { PersonStatus, RegistryRecordStatus, UserRole } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { AuditLogService } from "../common/audit-log.service.js";
import { rosterParticipantGroupSelect, rosterParticipantWhere } from "../common/roster-participant-filter.js";
import type { ManualRosterMembershipWriteDto, RosterPeopleQueryDto } from "../registry.dto.js";

@Injectable()
export class RosterService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditLogService) {}

  async listGroups(principal: AuthenticatedPrincipal) {
    this.assertCade(principal);
    return this.prisma.rosterGroup.findMany({ where: { area: principal.area }, select: { id: true, recordId: true, organizationType: true, department: true, municipality: true, village: true, opinionName: true, _count: { select: { memberships: true } } }, orderBy: [{ recordId: "asc" }], take: 2000 });
  }

  async searchPeople(principal: AuthenticatedPrincipal, query: RosterPeopleQueryDto) {
    this.assertAdmin(principal);
    const search = query.search?.trim();
    if (!search || search.length < 2) return [];
    return this.prisma.person.findMany({
      where: { area: principal.area, status: PersonStatus.active, OR: [
        { personCode: { contains: search, mode: "insensitive" } },
        { firstNames: { contains: search, mode: "insensitive" } },
        { lastNames: { contains: search, mode: "insensitive" } },
      ] },
      select: { id: true, personCode: true, firstNames: true, lastNames: true },
      orderBy: [{ lastNames: "asc" }, { firstNames: "asc" }], take: 20,
    });
  }

  async listMemberships(principal: AuthenticatedPrincipal, groupId: string) {
    this.assertCade(principal);
    const group = await this.prisma.rosterGroup.findFirst({ where: { id: groupId, area: principal.area }, select: { id: true } });
    if (!group) throw new ConflictException("No se encontró el grupo del padrón en CADE.");
    const [imported, manual] = await Promise.all([
      this.prisma.rosterMembership.findMany({ where: { rosterGroupId: groupId, area: principal.area, person: { is: { status: PersonStatus.active } } }, select: { id: true, memberName: true, sourceRow: true, reportedAge: true, createdAt: true, person: { select: { id: true, personCode: true, firstNames: true, lastNames: true, nationalId: true, organization: true, birthDate: true } } }, orderBy: [{ person: { lastNames: "asc" } }] }),
      this.prisma.manualRosterMembership.findMany({ where: { rosterGroupId: groupId, area: principal.area, status: RegistryRecordStatus.active, person: { is: { status: PersonStatus.active } } }, select: { id: true, memberName: true, createdAt: true, person: { select: { id: true, personCode: true, firstNames: true, lastNames: true, nationalId: true, organization: true, birthDate: true } } }, orderBy: [{ person: { lastNames: "asc" } }] }),
    ]);
    return [
      ...imported.map((membership) => ({ ...membership, source: "imported" as const })),
      ...manual.map((membership) => ({ ...membership, source: "manual" as const, sourceRow: null, reportedAge: null })),
    ].sort((left, right) => `${left.person.lastNames} ${left.person.firstNames}`.localeCompare(`${right.person.lastNames} ${right.person.firstNames}`, "es"));
  }

  async listParticipants(principal: AuthenticatedPrincipal, groupId: string) {
    this.assertCade(principal);
    const group = await this.prisma.rosterGroup.findFirst({
      where: { id: groupId, area: principal.area },
      select: rosterParticipantGroupSelect,
    });
    if (!group) throw new ConflictException("No se encontró la organización seleccionada en CADE.");
    const people = await this.prisma.person.findMany({
      where: rosterParticipantWhere(principal, group),
      select: {
        id: true, personCode: true, firstNames: true, lastNames: true, nationalId: true, organization: true, birthDate: true,
        importedMembership: { select: { rosterGroupId: true, memberName: true, reportedAge: true } },
        manualMembership: { select: { rosterGroupId: true, memberName: true, status: true } },
      },
    });
    return people.sort((a, b) => a.firstNames.localeCompare(b.firstNames, "es-HN")
      || a.lastNames.localeCompare(b.lastNames, "es-HN") || a.id.localeCompare(b.id))
      .map(({ importedMembership, manualMembership, ...person }) => {
        const imported = importedMembership?.rosterGroupId === groupId ? importedMembership : null;
        const manual = manualMembership?.rosterGroupId === groupId && manualMembership.status === RegistryRecordStatus.active ? manualMembership : null;
        return { person, memberName: imported?.memberName ?? manual?.memberName ?? null, reportedAge: imported?.reportedAge ?? null };
      });
  }

  async addManualMembership(principal: AuthenticatedPrincipal, groupId: string, input: ManualRosterMembershipWriteDto) {
    this.assertAdmin(principal);
    const [group, person, imported, existing] = await Promise.all([
      this.prisma.rosterGroup.findFirst({ where: { id: groupId, area: principal.area }, select: { id: true } }),
      this.prisma.person.findFirst({ where: { id: input.personId, area: principal.area, status: PersonStatus.active }, select: { id: true } }),
      this.prisma.rosterMembership.findFirst({ where: { personId: input.personId, area: principal.area }, select: { id: true } }),
      this.prisma.manualRosterMembership.findFirst({ where: { personId: input.personId, area: principal.area }, select: { id: true, status: true } }),
    ]);
    if (!group || !person) throw new ConflictException("Selecciona un grupo y una persona activa de CADE.");
    if (imported) throw new ConflictException("La persona ya pertenece a un padrón importado; no se puede duplicar como asociación manual.");
    if (existing?.status === RegistryRecordStatus.active) throw new ConflictException("La persona ya tiene una asociación manual activa.");
    return this.prisma.$transaction(async (tx) => {
      const membership = existing
        ? await tx.manualRosterMembership.update({ where: { id: existing.id }, data: { rosterGroupId: groupId, memberName: input.memberName?.trim() || null, status: RegistryRecordStatus.active } })
        : await tx.manualRosterMembership.create({ data: { area: principal.area, rosterGroupId: groupId, personId: person.id, memberName: input.memberName?.trim() || null, createdById: principal.id } });
      await this.audit.record(tx, principal, "manual_roster_membership", membership.id, existing ? "reactivated" : "created", ["rosterGroupId", "personId", "memberName", "status"]);
      return membership;
    });
  }

  async deactivateManualMembership(principal: AuthenticatedPrincipal, groupId: string, membershipId: string) {
    this.assertAdmin(principal);
    const existing = await this.prisma.manualRosterMembership.findFirst({ where: { id: membershipId, rosterGroupId: groupId, area: principal.area, status: RegistryRecordStatus.active }, select: { id: true } });
    if (!existing) throw new ConflictException("No se encontró la asociación manual activa.");
    return this.prisma.$transaction(async (tx) => {
      const membership = await tx.manualRosterMembership.update({ where: { id: existing.id }, data: { status: RegistryRecordStatus.inactive } });
      await this.audit.record(tx, principal, "manual_roster_membership", membership.id, "deactivated", ["status"]);
      return membership;
    });
  }

  private assertAdmin(principal: AuthenticatedPrincipal) {
    if (principal.area !== "CADE" || principal.role !== UserRole.administrador) throw new ForbiddenException("La importación de padrón está habilitada sólo para administración de CADE.");
  }

  private assertCade(principal: AuthenticatedPrincipal) {
    if (principal.area !== "CADE") throw new ForbiddenException("El padrón de CADE sólo está disponible dentro del ámbito CADE.");
  }
}
