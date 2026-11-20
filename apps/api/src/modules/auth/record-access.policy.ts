import { Injectable } from "@nestjs/common";
import type { AuthenticatedPrincipal } from "./auth.types.js";
type ProgramArea = AuthenticatedPrincipal["area"];

export type ScopedRecord = {
  area: ProgramArea;
  createdById: string;
  assignedUserIds?: readonly string[];
};

@Injectable()
export class RecordAccessPolicy {
  canRead(principal: AuthenticatedPrincipal, record: ScopedRecord): boolean {
    if (record.area !== principal.area) return false;
    if (principal.role === "administrador" || principal.generalAnalysis) return true;
    if (principal.role !== "user") return false;
    return record.createdById === principal.id || record.assignedUserIds?.includes(principal.id) === true;
  }

  canEdit(principal: AuthenticatedPrincipal, record: ScopedRecord): boolean {
    return principal.role !== "administrador_general" && this.canRead(principal, record);
  }

  canCancel(principal: AuthenticatedPrincipal, record: ScopedRecord): boolean {
    return this.canEdit(principal, record);
  }

  canManageAccount(principal: AuthenticatedPrincipal, targetArea: ProgramArea): boolean {
    return principal.role === "administrador" && principal.area === targetArea;
  }
}
