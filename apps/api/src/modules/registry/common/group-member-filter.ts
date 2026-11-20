import { RegistryRecordStatus, UserRole, type Prisma } from "../../../generated/prisma/client.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { personAccessWhere } from "./access-filters.js";

export function groupMemberWhere(principal: AuthenticatedPrincipal, group: { id: string; name: string }): Prisma.PersonWhereInput {
    const name = { equals: group.name.trim(), mode: "insensitive" as const };
    const rosterGroup = { OR: [{ opinionName: name }, { recordId: name, OR: [{ opinionName: null }, { opinionName: "" }] }] };
    return {
      AND: [personAccessWhere(principal), {
        OR: [
          { localGroupMembership: { some: { groupId: group.id, status: RegistryRecordStatus.active } } },
          {
            NOT: { localGroupMembership: { some: { groupId: group.id, status: RegistryRecordStatus.inactive } } },
            OR: [
              { organization: name },
              { importedMembership: { is: { rosterGroup } } },
              { manualMembership: { is: { rosterGroup, status: RegistryRecordStatus.active } } },
              { participations: { some: { area: principal.area, organization: name, ...(principal.role === UserRole.user ? { createdById: principal.id } : {}) } } },
            ],
          },
        ],
      }],
    };
  }
