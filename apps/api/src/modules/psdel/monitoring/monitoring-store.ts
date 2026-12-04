import type { Kind, Values } from "./monitoring-definition.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";

export type StoredRecord = {
  id: string;
  kind: Kind;
  data: Values;
  createdById: string | null;
  parentId: string | null;
  amount: string | null;
};
export type RecordInput = Pick<StoredRecord, "data" | "parentId" | "amount">;

export interface MonitoringTransaction {
  find(kind: Kind, id: string): Promise<StoredRecord | null>;
  catalog(category: string, code?: string): Promise<StoredRecord[]>;
  referencedBy(kind: Kind, key: string, code: string): Promise<boolean>;
  hasChildren(id: string): Promise<boolean>;
  archiveChildren(id: string, kind?: Kind): Promise<void>;
  archive(id: string): Promise<void>;
  sumAmounts(kind: "rse-project" | "rse-activity", parentId: string, exceptId?: string): Promise<string>;
  save(kind: Kind, values: RecordInput, actorId: string, id?: string): Promise<StoredRecord>;
  audit(actorId: string, action: string, kind: Kind, id: string): Promise<void>;
  linkExtraActivity(user: AuthenticatedPrincipal, activityId: string, personId: string): Promise<void>;
  extraReferenceInUse(id: string): Promise<boolean>;
}

export abstract class MonitoringStore {
  abstract assertConfigured(): void;
  abstract read(kinds: Kind[]): Promise<StoredRecord[]>;
  abstract write<T>(action: (tx: MonitoringTransaction) => Promise<T>): Promise<T>;
}
