import { Injectable } from "@nestjs/common";
import type { Prisma } from "../../../generated/prisma/client.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";

@Injectable()
export class AuditLogService {
  record(
    tx: Prisma.TransactionClient,
    actor: AuthenticatedPrincipal,
    entityType: string,
    entityId: string,
    action: string,
    fields: string[] = [],
  ) {
    return tx.auditLog.create({
      data: { area: actor.area, actorId: actor.id, entityType, entityId, action, fields },
    });
  }
}
