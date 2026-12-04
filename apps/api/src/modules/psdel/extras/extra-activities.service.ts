import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PsdelPrismaService } from "../../../infrastructure/database/psdel-prisma.service.js";
import type { MonitoringRecord, Prisma } from "../../../generated/psdel/client.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { dateValue, isUniqueViolation } from "../../registry/common/access-filters.js";
import type { ActivityRosterParticipantDto, ActivityWriteDto, ParticipationUpdateDto, ParticipationWriteDto, RegistryListQueryDto } from "../../registry/registry.dto.js";
import { fixedCatalogCodes, type Values } from "../monitoring/monitoring-definition.js";
import { isCalendarDate } from "../monitoring/monitoring-validation.js";
import { assertExtrasAccess, extraActivityScope, extraPersonScope, psdelRosterId, psdelRosterName } from "./extras-access.js";

const projectSelect = { id: true, name: true, code: true, status: true } as const;
const activityInclude = { project: { select: projectSelect }, assignments: { select: { userId: true } } } as const;
const activityMissing = () => new NotFoundException("No se encontró la actividad extra entre tus registros autorizados.");
const personMissing = () => new NotFoundException("No se encontró la persona entre tus registros autorizados de PSDEL.");
const pageSize = 20;
type Tx = Prisma.TransactionClient;
type Activity = Prisma.ExtraActivityGetPayload<{ include: typeof activityInclude }>;
const values = (row: Pick<MonitoringRecord, "data">) => row.data as Values;
const textValue = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
const personName = (row: MonitoringRecord) => [values(row).firstName, values(row).lastName].filter(Boolean).join(" ");

function personView(row: MonitoringRecord) {
  const data = values(row);
  const sex = textValue(data.sex);
  return {
    id: row.id, area: "PSDEL", personCode: "PS-" + row.id.slice(0, 8).toUpperCase(),
    firstNames: String(data.firstName ?? ""), lastNames: String(data.lastName ?? ""), nationalId: textValue(data.dni),
    status: "active", organization: textValue(data.groupName), birthDate: null, jobRole: null,
    extraOrganizationId: textValue(data.extraOrganizationId),
    phone: textValue(data.phone), createdById: row.createdById, createdAt: row.createdAt,
    assignments: [], sex: sex ? { name: fixedCatalogCodes.sex[sex] ?? sex } : null,
  };
}

async function audit(tx: Tx, user: AuthenticatedPrincipal, action: string, entity: string, entityId: string) {
  await tx.psdelAuditLog.create({ data: { actorId: user.id, action, entity, entityId } });
}

async function accessibleActivity(db: Tx, user: AuthenticatedPrincipal, id: string) {
  const row = await db.extraActivity.findFirst({ where: { id, ...extraActivityScope(user) }, include: activityInclude });
  if (!row) throw activityMissing();
  return row;
}

function participationView(row: Prisma.ExtraParticipationGetPayload<{ include: { person: true } }>) {
  return { ...row, area: "PSDEL", participationCode: "PAR-EX-" + row.id.slice(0, 8).toUpperCase(),
    status: row.cancelledAt ? "cancelled" : "active", duplicateConfirmed: Boolean(row.duplicateReason), person: personView(row.person) };
}

function belongsToRoster(row: MonitoringRecord, group: { id: string; label: string }) {
  const person = values(row);
  return group.id === psdelRosterId || person.extraOrganizationId === group.id ||
    textValue(person.groupName)?.toLocaleLowerCase("es-HN") === group.label.toLocaleLowerCase("es-HN");
}

async function addParticipants(tx: Tx, user: AuthenticatedPrincipal, activity: Activity, inputs: ActivityRosterParticipantDto[], enforceRoster = true) {
  const ids = inputs.map(({ personId }) => personId);
  if (!ids.length || new Set(ids).size !== ids.length) throw new ConflictException("Selecciona al menos una persona, sin repetir registros.");
  const people = await tx.monitoringRecord.findMany({ where: { ...extraPersonScope(user), id: { in: ids } } });
  if (people.length !== ids.length) throw personMissing();
  if (enforceRoster && activity.rosterGroupId !== psdelRosterId) {
    const group = await tx.monitoringRecord.findUnique({ where: { id: activity.rosterGroupId }, select: { id: true, data: true } });
    if (!group || people.some((person) => !belongsToRoster(person, { id: group.id, label: String(values(group).label ?? "") }))) {
      throw new ConflictException("Hay personas que no pertenecen al listado de la organización elegida.");
    }
  }
  if (await tx.extraParticipation.findFirst({ where: { activityId: activity.id, personId: { in: ids }, cancelledAt: null }, select: { id: true } })) {
    throw new ConflictException("Una o más personas de la lista ya participan en esta actividad extra.");
  }
  const organizations = new Map(people.map((person) => [person.id, textValue(values(person).groupName)]));
  const rows = await tx.extraParticipation.createManyAndReturn({ data: inputs.map((input) => ({
    activityId: activity.id, personId: input.personId, participationDate: activity.activityDate,
    signatureRecorded: input.signatureRecorded ?? true, observations: input.observations || null,
    organization: organizations.get(input.personId), createdById: user.id,
  })) });
  await tx.psdelAuditLog.createMany({ data: rows.map(({ id }) => ({ entity: "extra-participation", action: "create", entityId: id, actorId: user.id })) });
}

// Also used when the existing PSDEL person form saves a ficha and an extra participation together.
export async function linkRegisteredExtraPerson(tx: Tx, user: AuthenticatedPrincipal, activityId: string, personId: string) {
  assertExtrasAccess(user);
  const activity = await accessibleActivity(tx, user, activityId);
  const existing = await tx.extraParticipation.findFirst({ where: { activityId, personId, cancelledAt: null } });
  if (!existing) await addParticipants(tx, user, activity, [{ personId, signatureRecorded: true }], false);
}

@Injectable()
export class ExtraActivitiesService {
  constructor(private readonly db: PsdelPrismaService) {}

  private authorize(user: AuthenticatedPrincipal) {
    assertExtrasAccess(user);
    this.db.assertConfigured();
  }

  private write<T>(user: AuthenticatedPrincipal, operation: (tx: Tx) => Promise<T>) {
    this.authorize(user);
    return this.db.$transaction(async (tx) => {
      // Share the lock with PSDEL person writes and archives.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(161610572, 20261119)`;
      return operation(tx);
    }).catch((error: unknown) => {
      if (isUniqueViolation(error)) throw new ConflictException("Una persona ya tiene una participación activa en esta actividad.");
      throw error;
    });
  }

  private async describe(rows: Activity[]) {
    const ids = [...new Set(rows.flatMap((row) => [row.rosterGroupId, row.typeCatalogId, row.modalityCatalogId, ...row.indicatorIds]).filter((id): id is string => Boolean(id)))];
    const related = await this.db.monitoringRecord.findMany({ where: { id: { in: ids } }, select: { id: true, data: true } });
    const names = new Map(related.map((row) => [row.id, String(values(row).label ?? values(row).name ?? "")]));
    names.set(psdelRosterId, psdelRosterName);
    return rows.map((row) => ({
      ...row, area: "PSDEL", rosterGroup: { recordId: names.get(row.rosterGroupId) ?? "Organización PSDEL", opinionName: null },
      type: row.typeCatalogId ? { name: names.get(row.typeCatalogId) ?? "" } : null,
      modality: row.modalityCatalogId ? { name: names.get(row.modalityCatalogId) ?? "" } : null,
      activityIndicators: row.indicatorIds.flatMap((id) => names.has(id) ? [{ indicatorId: id, indicator: { name: names.get(id) } }] : []),
    }));
  }

  async list(user: AuthenticatedPrincipal, query: RegistryListQueryDto) {
    this.authorize(user);
    const search = query.search.trim();
    const where: Prisma.ExtraActivityWhereInput = {
      AND: [extraActivityScope(user), {
        ...(query.status === "all" ? {} : { status: query.status === "active" ? "active" : "draft" }),
        ...(query.projectId ? { projectId: query.projectId } : {}),
        ...(query.activityDate ? { activityDate: dateValue(query.activityDate) } : {}),
        ...(query.department ? { department: query.department } : {}),
        ...(query.technician ? { fieldTechnicians: { has: query.technician } } : {}),
        ...(query.groupId ? { rosterGroupId: query.groupId } : {}),
        ...(search ? { OR: [{ activityCode: { contains: search, mode: "insensitive" } }, { topic: { contains: search, mode: "insensitive" } },
          { leadTechnician: { contains: search, mode: "insensitive" } }, { project: { name: { contains: search, mode: "insensitive" } } }] } : {}),
      }],
    };
    const [rows, total] = await this.db.$transaction([
      this.db.extraActivity.findMany({ where, include: activityInclude, orderBy: [{ activityDate: "desc" }, { activityCode: "asc" }],
        skip: (query.page - 1) * pageSize, take: pageSize }),
      this.db.extraActivity.count({ where }),
    ]);
    return { items: await this.describe(rows), page: query.page, pageSize, total };
  }

  async get(user: AuthenticatedPrincipal, id: string) {
    this.authorize(user);
    const [view] = await this.describe([await accessibleActivity(this.db, user, id)]);
    return view;
  }

  options(user: AuthenticatedPrincipal) {
    this.authorize(user);
    return this.db.extraActivity.findMany({ where: extraActivityScope(user), select: {
      id: true, activityCode: true, activityDate: true, topic: true, project: { select: { name: true } },
    }, orderBy: [{ activityDate: "desc" }, { id: "asc" }] });
  }

  async save(user: AuthenticatedPrincipal, input: ActivityWriteDto, id?: string) {
    const { projectId, activityDate, startTime, endTime, leadTechnician, fieldTechnicians, rosterGroupId, typeCatalogId,
      modalityCatalogId, indicatorIds, assignedUserIds, status, rosterParticipants, rosterPersonIds, recordingResponsible, ...fields } = input;
    if (!isCalendarDate(activityDate.slice(0, 10))) throw new ConflictException("Revisa la fecha de la actividad extra.");
    if (startTime && endTime && endTime <= startTime) throw new ConflictException("La hora de finalización debe ser posterior a la de inicio.");
    if (!rosterGroupId) throw new ConflictException("Selecciona una organización de PSDEL.");
    const nextId = await this.write(user, async (tx) => {
      const current = id ? await accessibleActivity(tx, user, id) : null;
      if (current?.project.status === "closed" || !await tx.extraProject.findFirst({ where: { id: projectId, status: "active" }, select: { id: true } })) {
        throw new ConflictException("Selecciona un proyecto extra activo.");
      }
      await this.validateOption(tx, user, rosterGroupId, "extraOrganization", current?.rosterGroupId);
      if (typeCatalogId) await this.validateOption(tx, user, typeCatalogId, "extraActivityType", current?.typeCatalogId);
      if (modalityCatalogId) await this.validateOption(tx, user, modalityCatalogId, "extraModality", current?.modalityCatalogId);
      const indicators = [...new Set(indicatorIds ?? current?.indicatorIds ?? [])];
      const newIndicators = indicators.filter((item) => !current?.indicatorIds.includes(item));
      const valid = await tx.monitoringRecord.count({ where: { id: { in: newIndicators }, kind: "indicator", archivedAt: null,
        ...(user.role === "administrador" ? {} : { data: { path: ["area"], equals: user.psdelModule ?? "" } }) } });
      if (valid !== newIndicators.length) throw new ConflictException("Selecciona indicadores de tu área de PSDEL.");
      const assignments = assignedUserIds === undefined ? undefined : [...new Set(assignedUserIds)];
      if (assignments?.length) {
        if (user.role !== "administrador") throw new ForbiddenException("Sólo el coordinador puede asignar una actividad extra.");
        const count = await tx.user.count({ where: { id: { in: assignments }, area: "PSDEL", role: "user", isActive: true, psdelModule: { not: null } } });
        if (count !== assignments.length) throw new ConflictException("Selecciona cuentas activas de PSDEL.");
      }
      const parsedDate = dateValue(activityDate)!;
      const data = { projectId, activityDate: parsedDate, startTime: startTime || null, endTime: endTime || null,
        leadTechnician, fieldTechnicians: (fieldTechnicians ?? []).map((name) => name.trim()).filter(Boolean), rosterGroupId,
        typeCatalogId: typeCatalogId ?? null, modalityCatalogId: modalityCatalogId ?? null, indicatorIds: indicators,
        component: fields.component || null, result: fields.result || null, operationalPlanActivity: fields.operationalPlanActivity || null,
        thematicArea: fields.thematicArea || null, topic: fields.topic || null, subtopic: fields.subtopic || null, methodology: fields.methodology || null,
        department: fields.department || null, municipality: fields.municipality || null, village: fields.village || null, hamlet: fields.hamlet || null,
        community: fields.community || null, microbasin: fields.microbasin || null, latitude: fields.latitude ?? null, longitude: fields.longitude ?? null,
        objective: fields.objective || null, description: fields.description || null, observations: fields.observations || null,
        recordingResponsible: recordingResponsible || current?.recordingResponsible || user.email };
      const row = current
        ? await tx.extraActivity.update({ where: { id: current.id }, data, include: activityInclude })
        : await tx.extraActivity.create({ data: { ...data, status: status === "active" ? "active" : "draft", createdById: user.id }, include: activityInclude });
      if (assignments && user.role === "administrador") {
        await tx.extraActivityAssignment.deleteMany({ where: { activityId: row.id } });
        if (assignments.length) await tx.extraActivityAssignment.createMany({ data: assignments.map((userId) => ({ activityId: row.id, userId })) });
      }
      if (current && parsedDate.getTime() !== current.activityDate.getTime()) {
        await tx.extraParticipation.updateMany({ where: { activityId: row.id }, data: { participationDate: parsedDate } });
      }
      if (!current) await addParticipants(tx, user, row, rosterParticipants ?? (rosterPersonIds ?? []).map((personId) => ({ personId, signatureRecorded: true })));
      await audit(tx, user, current ? "update" : "create", "extra-activity", row.id);
      return row.id;
    });
    return this.get(user, nextId);
  }

  publish(user: AuthenticatedPrincipal, id: string) {
    if (user.role !== "administrador") throw new ForbiddenException("Sólo el coordinador puede publicar un borrador.");
    return this.write(user, async (tx) => {
      const row = await accessibleActivity(tx, user, id);
      if (row.project.status !== "active") throw new ConflictException("El proyecto extra está cerrado.");
      if (row.status === "draft") {
        await tx.extraActivity.update({ where: { id }, data: { status: "active" } });
        await audit(tx, user, "publish", "extra-activity", id);
      }
    }).then(() => this.get(user, id));
  }

  remove(user: AuthenticatedPrincipal, id: string) {
    return this.write(user, async (tx) => {
      await accessibleActivity(tx, user, id);
      await tx.extraActivity.delete({ where: { id } });
      await audit(tx, user, "delete", "extra-activity", id);
    });
  }

  async people(user: AuthenticatedPrincipal, search = "", page = 1) {
    this.authorize(user);
    const people = await this.db.monitoringRecord.findMany({ where: extraPersonScope(user) });
    const term = search.trim().toLocaleLowerCase("es-HN");
    const rows = people.filter((person) => !term || [personName(person), values(person).dni].some((value) => String(value ?? "").toLocaleLowerCase("es-HN").includes(term)))
      .sort((a, b) => personName(a).localeCompare(personName(b), "es-HN"));
    return { items: rows.slice((page - 1) * pageSize, page * pageSize).map(personView), page, pageSize, total: rows.length };
  }

  async person(user: AuthenticatedPrincipal, id: string) {
    this.authorize(user);
    const row = await this.db.monitoringRecord.findFirst({ where: { ...extraPersonScope(user), id } });
    if (!row) throw personMissing();
    return personView(row);
  }

  async organizations(user: AuthenticatedPrincipal) {
    this.authorize(user);
    const rows = await this.db.monitoringRecord.findMany({ where: { kind: "catalog", archivedAt: null, OR: [
      { data: { path: ["category"], equals: "extraOrganization" } },
      ...(user.role === "administrador" || user.psdelModule === "gag" ? [{ data: { path: ["category"], equals: "gagGroupName" } }] : []),
    ] } });
    return [{ id: psdelRosterId, recordId: psdelRosterName }, ...rows.map((row) => ({ id: row.id, recordId: String(values(row).label) }))]
      .map((row) => ({ ...row, opinionName: null, organizationType: null, department: null, municipality: null, village: null, _count: { memberships: 0 } }));
  }

  async roster(user: AuthenticatedPrincipal, id: string) {
    this.authorize(user);
    const group = (await this.organizations(user)).find((item) => item.id === id);
    if (!group) throw new NotFoundException("No se encontró la organización PSDEL.");
    const rows = await this.db.monitoringRecord.findMany({ where: extraPersonScope(user) });
    return rows.filter((row) => belongsToRoster(row, { id, label: group.recordId }))
      .map((row) => ({ id: row.id, person: personView(row), reportedAge: values(row).age ?? null, memberName: null }));
  }

  async filterOptions(user: AuthenticatedPrincipal) {
    this.authorize(user);
    const rows = await this.db.extraActivity.findMany({ where: extraActivityScope(user), select: { fieldTechnicians: true, department: true, rosterGroupId: true } });
    const order = (a: string, b: string) => a.localeCompare(b, "es-HN");
    return { departments: [...new Set(rows.flatMap((row) => row.department ? [row.department] : []))].sort(order),
      technicians: [...new Set(rows.flatMap((row) => row.fieldTechnicians))].sort(order),
      groups: (await this.organizations(user)).filter((group) => rows.some((row) => row.rosterGroupId === group.id))
        .map(({ id, recordId: name }) => ({ id, name })).sort((a, b) => order(a.name, b.name)) };
  }

  async catalogs(user: AuthenticatedPrincipal, type: string) {
    this.authorize(user);
    const category = type === "activity_type" ? "extraActivityType" : type === "modality" ? "extraModality" : "";
    if (!category) return [];
    const rows = await this.db.monitoringRecord.findMany({ where: { kind: "catalog", archivedAt: null, data: { path: ["category"], equals: category } } });
    return rows.map((row) => ({ id: row.id, type, area: user.area, name: String(values(row).label), isActive: true, value: null, sortOrder: 0 }))
      .sort((a, b) => a.name.localeCompare(b.name, "es-HN"));
  }

  async indicators(user: AuthenticatedPrincipal) {
    this.authorize(user);
    const rows = await this.db.monitoringRecord.findMany({ where: { kind: "indicator", archivedAt: null,
      ...(user.role === "administrador" ? {} : { data: { path: ["area"], equals: user.psdelModule ?? "" } }) } });
    return { items: rows.map((row) => ({ id: row.id, name: String(values(row).name), isActive: true, projectId: null,
      unit: String(values(row).measurement ?? ""), target: values(row).goal ?? 0, description: values(row).description ?? null })) };
  }

  async assignable(user: AuthenticatedPrincipal) {
    this.authorize(user);
    if (user.role !== "administrador") throw new ForbiddenException("Acción reservada al coordinador.");
    return this.db.user.findMany({ where: { area: "PSDEL", role: "user", isActive: true, psdelModule: { not: null } },
      select: { id: true, email: true }, orderBy: { email: "asc" } });
  }

  async participations(user: AuthenticatedPrincipal, id: string) {
    this.authorize(user);
    await accessibleActivity(this.db, user, id);
    const rows = await this.db.extraParticipation.findMany({ where: { activityId: id, person: extraPersonScope(user) }, include: { person: true } });
    return rows.sort((a, b) => personName(a.person).localeCompare(personName(b.person), "es-HN") || a.id.localeCompare(b.id)).map(participationView);
  }

  async personActivities(user: AuthenticatedPrincipal, id: string) {
    await this.person(user, id);
    const rows = await this.db.extraParticipation.findMany({
      where: { personId: id, cancelledAt: null, activity: extraActivityScope(user) },
      select: { id: true, attended: true, participationDate: true, activity: {
        select: { id: true, activityCode: true, topic: true, project: { select: { name: true } } },
      } }, orderBy: [{ participationDate: "desc" }, { id: "asc" }],
    });
    return rows;
  }

  addRoster(user: AuthenticatedPrincipal, id: string, inputs: ActivityRosterParticipantDto[]) {
    return this.write(user, async (tx) => addParticipants(tx, user, await accessibleActivity(tx, user, id), inputs))
      .then(() => this.participations(user, id));
  }

  addOne(user: AuthenticatedPrincipal, id: string, input: ParticipationWriteDto) {
    return this.write(user, async (tx) => {
      const activity = await accessibleActivity(tx, user, id);
      const person = await tx.monitoringRecord.findFirst({ where: { ...extraPersonScope(user), id: input.personId } });
      if (!person) throw personMissing();
      if (dateValue(input.participationDate)?.getTime() !== activity.activityDate.getTime()) throw new ConflictException("La fecha debe coincidir con la actividad.");
      if (input.duplicateConfirmed && user.role !== "administrador") throw new ForbiddenException("Sólo el coordinador puede confirmar un duplicado.");
      if (input.duplicateConfirmed && !input.duplicateReason) throw new ConflictException("Indica el motivo de la excepción.");
      const row = await tx.extraParticipation.create({ data: { activityId: id, personId: person.id, participationDate: activity.activityDate,
        attended: input.attended ?? true, signatureRecorded: input.signatureRecorded ?? false, duplicateReason: input.duplicateConfirmed ? input.duplicateReason : null,
        organization: input.organization ?? textValue(values(person).groupName), jobRole: input.jobRole || null,
        observations: input.observations || null, createdById: user.id }, include: { person: true } });
      await audit(tx, user, "create", "extra-participation", row.id);
      return participationView(row);
    });
  }

  changeParticipation(user: AuthenticatedPrincipal, id: string, participationId: string, input?: ParticipationUpdateDto) {
    return this.write(user, async (tx) => {
      const activity = await accessibleActivity(tx, user, id);
      const row = await tx.extraParticipation.findFirst({ where: { id: participationId, activityId: id, person: extraPersonScope(user), cancelledAt: null } });
      if (!row) throw new NotFoundException("No se encontró la participación activa.");
      if (input?.participationDate && dateValue(input.participationDate)?.getTime() !== activity.activityDate.getTime()) throw new ConflictException("La fecha debe coincidir con la actividad.");
      const saved = await tx.extraParticipation.update({ where: { id: row.id }, data: input ? {
        attended: input.attended, signatureRecorded: input.signatureRecorded, organization: input.organization,
        jobRole: input.jobRole, observations: input.observations,
      } : { cancelledAt: new Date() }, include: { person: true } });
      await audit(tx, user, input ? "update" : "cancel", "extra-participation", row.id);
      return participationView(saved);
    });
  }

  private async validateOption(tx: Tx, user: AuthenticatedPrincipal, id: string, category: string, unchanged?: string | null) {
    if (id === unchanged || category === "extraOrganization" && id === psdelRosterId) return;
    const allowed = category === "extraOrganization" && (user.role === "administrador" || user.psdelModule === "gag") ? [category, "gagGroupName"] : [category];
    const item = await tx.monitoringRecord.findFirst({ where: { id, kind: "catalog", archivedAt: null } });
    if (!item || !allowed.includes(String(values(item).category))) throw new ConflictException("Selecciona una opción vigente de los catálogos de PSDEL.");
  }
}
