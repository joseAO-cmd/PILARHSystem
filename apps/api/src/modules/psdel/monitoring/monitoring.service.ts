import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { isUUID } from "class-validator";
import { MonitoringStore, type MonitoringTransaction, type StoredRecord } from "./monitoring-store.js";
import { cents } from "./monitoring-money.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { assertPsdel, canManage, visibleAreas } from "./monitoring-access.js";
import { areas, catalogLabels, departments, fixedCatalogCodes, forms, kinds, type Kind, type Values } from "./monitoring-definition.js";
import { isCalendarDate, nameFor, validateRecord } from "./monitoring-validation.js";
import { buildMonitoringAnalysis } from "./monitoring-analysis.js";
import { personKinds, psdelRosterId } from "../extras/extras-access.js";

function recordView(row: StoredRecord) {
  const data = row.kind === "catalog" && row.data.category === "area" && row.data.code === "education" && row.data.label === "Jornadas"
    ? { ...row.data, label: areas.education }
    : (row.kind === "rse-project" || row.kind === "rse-beneficiary") && row.data.lastName
      ? { ...row.data, firstName: [row.data.firstName, row.data.lastName].filter(Boolean).join(" "), lastName: "" }
      : row.data;
  return { ...row, data, name: nameFor(row.kind, data) };
}
export type RecordView = ReturnType<typeof recordView>;

@Injectable()
export class MonitoringService {
  constructor(private readonly db: MonitoringStore) {}

  private assertReady(user: AuthenticatedPrincipal) {
    assertPsdel(user);
    this.db.assertConfigured();
  }

  private async read(kindsToRead: Kind[]) {
    const rows = await this.db.read(kindsToRead);
    return rows.map(recordView);
  }

  private definitions() { return { forms, catalogLabels, fixedCatalogCodes, departments, areas }; }

  async workspace(user: AuthenticatedPrincipal, rseRegistration: boolean) {
    this.assertReady(user);
    if (user.role === "administrador_general") throw new ForbiddenException();
    const scope = visibleAreas(user);
    const allowed = kinds.filter((kind) => {
      if (kind === "extra-person") return user.role === "administrador" || Boolean(user.psdelModule);
      const area = forms[kind].area;
      if (kind === "rse-beneficiary" && user.role === "user") return false;
      return kind === "catalog" || (area ? scope.includes(area) : user.role === "administrador");
    });
    const rows = (await this.read(allowed)).filter((row) =>
      (row.kind !== "catalog" || row.data.category !== "gagGroupName" || scope.includes("gag")) &&
      (row.kind !== "extra-person" || user.role === "administrador" || row.createdById === user.id || row.data.source === user.psdelModule));
    return { ...this.definitions(), rows: rows.map(({ createdById, ...row }) => {
      const editable = canManage(user, row.kind, "update") && (user.role === "administrador" || user.id === createdById);
      const deletable = canManage(user, row.kind, "delete");
      if (user.role !== "user" || user.psdelModule !== "rse") return { ...row, editable, deletable };
      if (row.kind === "rse-investment" || row.kind === "rse-provider") return { ...row, editable, data: rseRegistration ? row.data : {} };
      if (row.kind === "rse-project") {
        if (editable) return { ...row, editable };
        const { firstName, department, municipality, startDate } = row.data;
        return { ...row, editable, data: { name: row.name, firstName, department, municipality, startDate } };
      }
      return { ...row, editable };
    }) };
  }

  async analysis(user: AuthenticatedPrincipal, query: { area?: string; project?: string; from?: string; to?: string }) {
    this.assertReady(user);
    const scope = visibleAreas(user);
    if ([query.from, query.to].some((value) => value !== undefined && (typeof value !== "string" || !isCalendarDate(value))) ||
        (query.from && query.to && query.from > query.to)) {
      throw new BadRequestException("El rango de fechas no es válido.");
    }
    if (query.area && !scope.some((area) => area === query.area)) throw new ForbiddenException("No tienes acceso al área seleccionada.");
    const areasToRead = scope.filter((area) => !query.area || query.area === area);
    const rows = await this.read(kinds.filter((kind) => {
      const area = forms[kind].area;
      return !area || areasToRead.includes(area);
    }));
    return buildMonitoringAnalysis(rows, areasToRead, query, user.role !== "user");
  }

  private async getActive(tx: MonitoringTransaction, kind: Kind, id: string) {
    const row = await tx.find(kind, id);
    if (!row) throw new NotFoundException("No se encontró el registro solicitado.");
    return row;
  }

  async save(user: AuthenticatedPrincipal, kind: Kind, body: unknown, id?: string) {
    this.assertReady(user);
    if (!canManage(user, kind, id ? "update" : "create")) throw new ForbiddenException("No tienes permisos para guardar este registro.");
    const values = validateRecord(kind, body);
    const { extraActivityId, extraOrganizationId } = body as Record<string, unknown>;
    for (const id of [extraActivityId, extraOrganizationId]) {
      if (id !== undefined && id !== "" && (!personKinds.includes(kind) || typeof id !== "string" || !isUUID(id))) {
        throw new BadRequestException("La vinculación de proyectos extras no es válida.");
      }
    }
    return this.db.write(async (tx) => {
      const prior = id ? await this.getActive(tx, kind, id) : null;
      if (prior) this.assertOwnership(user, prior);
      const { data, parentId, amount } = values;
      if (kind === "extra-person") data.source = prior?.data.source ?? user.psdelModule ?? "";
      if (prior?.data.extraOrganizationId) data.extraOrganizationId = prior.data.extraOrganizationId;
      if (typeof extraOrganizationId === "string" && extraOrganizationId && extraOrganizationId !== psdelRosterId) {
        const organization = await tx.find("catalog", extraOrganizationId);
        if (!organization || !["extraOrganization", "gagGroupName"].includes(String(organization.data.category)) ||
            (organization.data.category === "gagGroupName" && !visibleAreas(user).includes("gag"))) {
          throw new BadRequestException("Selecciona una organización habilitada para proyectos extras.");
        }
        data.extraOrganizationId = extraOrganizationId;
      }
      for (const field of forms[kind].fields) {
        if (field.reference && parentId) await this.getActive(tx, field.reference, parentId);
        if (field.category && data[field.key]) {
          const code = String(data[field.key]);
          const catalog = await tx.catalog(field.category, code);
          if (!catalog.length) throw new BadRequestException(`${field.label}: selecciona una opción válida.`);
        }
      }

      if (kind === "catalog") {
        const bodyCategory = (body as { category?: unknown }).category;
        const category = prior ? String((prior.data as Values).category) : bodyCategory;
        if (typeof category !== "string" || !Object.hasOwn(catalogLabels, category)) throw new BadRequestException("Selecciona una categoría válida.");
        const codes = Object.hasOwn(fixedCatalogCodes, category) ? fixedCatalogCodes[category] : undefined;
        const requestedCode = (body as { code?: unknown }).code;
        if (!prior && codes && (typeof requestedCode !== "string" || !Object.hasOwn(codes, requestedCode))) {
          throw new BadRequestException("Selecciona una opción válida para la categoría.");
        }
        const code = prior ? String((prior.data as Values).code) : codes ? String(requestedCode) : randomUUID();
        const peers = await tx.catalog(category);
        if (peers.some((row) => row.id !== id && recordView(row).name.localeCompare(String(data.label), "es-HN", { sensitivity: "base" }) === 0)) {
          throw new ConflictException("Ya existe una opción con ese nombre.");
        }
        if (!prior && peers.some((row) => (row.data as Values).code === code)) throw new ConflictException("Ya existe esa opción.");
        data.category = category;
        data.code = code;
      }

      if (kind === "rse-project" && parentId && amount !== null) {
        const investment = await this.getActive(tx, "rse-investment", parentId);
        const allocation = cents(amount);
        const budget = cents(investment.amount);
        if (allocation > budget) throw new ConflictException("La inversión asignada excede el límite de la inversión monetaria.");
        const committed = cents(await tx.sumAmounts("rse-project", parentId, id));
        if (committed + allocation > budget) throw new ConflictException("No hay suficientes fondos disponibles para esta asignación.");
      }
      if (kind === "rse-investment" && id && amount !== null && cents(await tx.sumAmounts("rse-project", id)) > cents(amount)) {
        throw new ConflictException("La inversión monetaria no puede ser menor que el monto ya asignado.");
      }

      if (kind === "rse-project" && id && cents(await tx.sumAmounts("rse-activity", id)) > cents(amount)) {
        throw new ConflictException("El monto asignado no puede ser menor al monto ejecutado en las actividades.");
      }
      if (kind === "rse-activity" && parentId) {
        const project = await this.getActive(tx, "rse-project", parentId);
        if (cents(await tx.sumAmounts("rse-activity", parentId, id)) + cents(amount) > cents(project.amount)) {
          throw new ConflictException("El monto ejecutado supera los fondos disponibles del proyecto.");
        }
      }
      if (kind === "gag-person" && data.groupName) {
        const label = String(data.groupName);
        const code = label.normalize("NFC").toLocaleLowerCase("es-HN");
        const [existing] = await tx.catalog("gagGroupName", code);
        if (existing) data.groupName = String(existing.data.label);
        else {
          const group = await tx.save("catalog", { data: { category: "gagGroupName", code, label }, parentId: null, amount: null }, user.id);
          await tx.audit(user.id, "create", "catalog", group.id);
        }
      }
      if (kind === "gag-emblematic" && parentId) {
        this.assertOwnership(user, await this.getActive(tx, "gag-activity", parentId));
      }
      if (prior && (kind === "gag-project" || kind === "gag-activity")) {
        const historical = kind === "gag-project" ? ["savings", "loans", "interest"] : ["weekday", "time"];
        for (const key of historical) {
          if (prior.data[key] !== undefined) data[key] = prior.data[key];
        }
      }

      const saved = await tx.save(kind, { data, parentId, amount }, user.id, id);
      await tx.audit(user.id, id ? "update" : "create", kind, saved.id);
      if (typeof extraActivityId === "string" && extraActivityId) await tx.linkExtraActivity(user, extraActivityId, saved.id);
      const { createdById: _owner, ...result } = recordView(saved);
      return { ...result, editable: canManage(user, kind, "update"), deletable: canManage(user, kind, "delete") };
    });
  }

  async remove(user: AuthenticatedPrincipal, kind: Kind, id: string) {
    this.assertReady(user);
    if (!canManage(user, kind, "delete")) throw new ForbiddenException("No tienes permisos para eliminar este registro.");
    await this.db.write(async (tx) => {
      const row = await this.getActive(tx, kind, id);
      this.assertOwnership(user, row);
      if ((kind === "indicator" || kind === "catalog" && ["extraOrganization", "extraActivityType", "extraModality", "gagGroupName"].includes(String(row.data.category))) &&
          await tx.extraReferenceInUse(row.id)) throw new ConflictException("Esta opción está vinculada con una actividad extra.");
      if (kind === "catalog") {
        const { category, code } = row.data as Values;
        for (const affected of kinds) {
          for (const field of forms[affected].fields.filter((item) => item.category === category)) {
            const inUse = await tx.referencedBy(affected, field.key, String(code));
            if (inUse) throw new ConflictException("Esta opción está en uso. Actualiza los registros asociados antes de eliminarla.");
          }
        }
      }

      if (kind === "rse-project") {
        await tx.archiveChildren(id);
      } else if (kind === "gag-activity") {
        await tx.archiveChildren(id, "gag-emblematic");
      } else if (kind !== "education-activity") {
        if (await tx.hasChildren(id)) throw new ConflictException("El registro tiene elementos asociados. Actualiza esos elementos antes de eliminarlo.");
      }
      await tx.archive(id);
      await tx.audit(user.id, "archive", kind, id);
    });
  }

  private assertOwnership(user: AuthenticatedPrincipal, row: StoredRecord) {
    if (user.role === "user" && row.createdById !== user.id) throw new ForbiddenException("Solo puedes modificar los registros que creaste.");
  }
}
