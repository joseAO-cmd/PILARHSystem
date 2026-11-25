import { PersonStatus, RegistryRecordStatus, type Prisma } from "../../../generated/prisma/client.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { personAccessWhere } from "./access-filters.js";

export const rosterParticipantGroupSelect = { id: true, opinionName: true, recordId: true } as const;

export function rosterParticipantWhere(
  principal: AuthenticatedPrincipal,
  group: { id: string; opinionName: string | null; recordId: string },
): Prisma.PersonWhereInput {
  const organizationNames = [group.opinionName?.trim(), group.recordId.trim()].filter((name): name is string => Boolean(name));
  return {
    AND: [personAccessWhere(principal), {
      status: PersonStatus.active,
      OR: [
        { importedMembership: { is: { rosterGroupId: group.id, area: principal.area } } },
        { manualMembership: { is: { rosterGroupId: group.id, area: principal.area, status: RegistryRecordStatus.active } } },
        { organization: { in: organizationNames, mode: "insensitive" } },
      ],
    }],
  };
}
