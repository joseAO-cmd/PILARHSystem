import { Injectable } from "@nestjs/common";
import type { MonitoringRecord, Prisma } from "../../generated/psdel/client.js";
import type { Kind, Values } from "../../modules/psdel/monitoring/monitoring-definition.js";
import { MonitoringStore, type MonitoringTransaction, type RecordInput, type StoredRecord } from "../../modules/psdel/monitoring/monitoring-store.js";
import { PsdelPrismaService } from "./psdel-prisma.service.js";
import { linkRegisteredExtraPerson } from "../../modules/psdel/extras/extra-activities.service.js";
import type { AuthenticatedPrincipal } from "../../modules/auth/auth.types.js";

const active = { archivedAt: null };
function stored(row: MonitoringRecord): StoredRecord {
  return { id: row.id, kind: row.kind as Kind, data: row.data as Values, createdById: row.createdById,
    parentId: row.parentId, amount: row.amount?.toFixed(2) ?? null };
}

class PrismaMonitoringTransaction implements MonitoringTransaction {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async find(kind: Kind, id: string) {
    const row = await this.db.monitoringRecord.findFirst({ where: { id, kind, ...active } });
    return row ? stored(row) : null;
  }

  async catalog(category: string, code?: string) {
    const rows = await this.db.monitoringRecord.findMany({ where: {
      ...active, kind: "catalog",
      AND: [{ data: { path: ["category"], equals: category } }, ...(code ? [{ data: { path: ["code"], equals: code } }] : [])],
    } });
    return rows.map(stored);
  }

  async referencedBy(kind: Kind, key: string, code: string) {
    return Boolean(await this.db.monitoringRecord.findFirst({
      where: { ...active, kind, data: { path: [key], equals: code } }, select: { id: true },
    }));
  }

  async hasChildren(id: string) {
    return Boolean(await this.db.monitoringRecord.findFirst({ where: { ...active, parentId: id }, select: { id: true } }));
  }

  async archiveChildren(id: string, kind?: Kind) {
    await this.db.monitoringRecord.updateMany({ where: { ...active, parentId: id, ...(kind ? { kind } : {}) }, data: { archivedAt: new Date() } });
  }

  async archive(id: string) {
    const now = new Date();
    const row = await this.db.monitoringRecord.update({ where: { id }, data: { archivedAt: now } });
    if (row.kind.endsWith("-person")) {
      await this.db.extraParticipation.updateMany({ where: { personId: id, cancelledAt: null }, data: { cancelledAt: now } });
    }
  }

  linkExtraActivity(user: AuthenticatedPrincipal, activityId: string, personId: string) {
    return linkRegisteredExtraPerson(this.db, user, activityId, personId);
  }

  async extraReferenceInUse(id: string) {
    return Boolean(await this.db.extraActivity.findFirst({ where: {
      OR: [{ rosterGroupId: id }, { typeCatalogId: id }, { modalityCatalogId: id }, { indicatorIds: { has: id } }],
    }, select: { id: true } }));
  }

  async sumAmounts(kind: "rse-project" | "rse-activity", parentId: string, exceptId?: string) {
    const total = await this.db.monitoringRecord.aggregate({
      where: { ...active, kind, parentId, ...(exceptId ? { id: { not: exceptId } } : {}) },
      _sum: { amount: true },
    });
    return total._sum.amount?.toFixed(2) ?? "0.00";
  }

  async save(kind: Kind, values: RecordInput, actorId: string, id?: string) {
    return stored(id
      ? await this.db.monitoringRecord.update({ where: { id }, data: values })
      : await this.db.monitoringRecord.create({ data: { ...values, kind, createdById: actorId } }));
  }

  async audit(actorId: string, action: string, kind: Kind, id: string) {
    await this.db.psdelAuditLog.create({ data: { actorId, action, entity: kind, entityId: id } });
  }
}

@Injectable()
export class PrismaMonitoringStore extends MonitoringStore {
  constructor(private readonly db: PsdelPrismaService) { super(); }
  assertConfigured() { this.db.assertConfigured(); }

  async read(kinds: Kind[]) {
    const rows = await this.db.monitoringRecord.findMany({
      where: { ...active, kind: { in: kinds } }, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
    return rows.map(stored);
  }

  write<T>(action: (tx: MonitoringTransaction) => Promise<T>): Promise<T> {
    return this.db.$transaction(async (tx) => {
      // Parent checks, balance checks and updates share the same serialization point.
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(161610572, 20261119)`;
      return action(new PrismaMonitoringTransaction(tx));
    });
  }
}
