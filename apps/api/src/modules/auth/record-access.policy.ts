import { Injectable } from "@nestjs/common";
import type { ProgramArea } from "../../generated/prisma/client.js";
import type { AuthenticatedPrincipal } from "./auth.types.js";

export type ScopedRecord = {
  area: ProgramArea;
  createdById: string;
  assignedUserIds?: readonly string[];
};

@Injectable()
export class RecordAccessPolicy {
  canRead(principal: AuthenticatedPrincipal, record: ScopedRecord): boolean {
    if (record.area !== principal.area) return false;
    if (principal.role === "administrador") return true;
    if (principal.role !== "user") return false;
    return record.createdById === principal.id || record.assignedUserIds?.includes(principal.id) === true;
  }

  canEdit(principal: AuthenticatedPrincipal, record: ScopedRecord): boolean {
    return this.canRead(principal, record);
  }

  canCancel(principal: AuthenticatedPrincipal, record: ScopedRecord): boolean {
    return this.canRead(principal, record);
  }

  canManageAccount(principal: AuthenticatedPrincipal, targetArea: ProgramArea): boolean {
    return principal.role === "administrador" && principal.area === targetArea;
  }
}
