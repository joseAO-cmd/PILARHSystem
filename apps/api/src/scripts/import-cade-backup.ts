import "reflect-metadata";
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { basename, isAbsolute, relative, resolve, sep } from "node:path";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  ActivityStatus,
  CatalogType,
  EvidenceReviewStatus,
  IndicatorMeasurement,
  PersonStatus,
  PrismaClient,
  ProjectStatus,
  ProgramArea,
  RegistryRecordStatus,
  ParticipationStatus,
  UserRole,
  type Prisma,
} from "../generated/prisma/client.js";

import { detectFile, safeOriginalName } from "../infrastructure/files/evidence-file.js";
import { PrivateEvidenceStorage } from "../infrastructure/files/private-evidence-storage.js";

type LegacyRow = Record<string, any>;
type LegacyBackup = {
  catalogs: LegacyRow[]; projects: LegacyRow[]; people: LegacyRow[]; opinions: LegacyRow[];
  rosterGroups: LegacyRow[]; rosterMemberships: LegacyRow[]; manualMemberships: LegacyRow[];
  localGroups: LegacyRow[]; indicators: LegacyRow[]; activities: LegacyRow[];
  activityIndicators: LegacyRow[]; participations: LegacyRow[]; evidences: LegacyRow[];
};

const BACKUP_PATH = resolve(process.cwd(), "../../backups/respaldo_completo_2026-11-13.dump");
const STAGING_DATABASE = "cade_backup_stage_20261116";
const NAMESPACE = Buffer.from("d6412d6f605f4dbba0d2c9fc5ec308d7", "hex");
const area = ProgramArea.CADE;
const importSource = "respaldo_completo_2026-11-13.dump";

function idFor(table: string, sourceId: unknown): string {
  const digest = createHash("sha1").update(Buffer.concat([NAMESPACE, Buffer.from(`${table}:${String(sourceId)}`)])).digest().subarray(0, 16);
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function text(value: unknown): string {
  if (value === null || value === undefined) return "";
  return value instanceof Date ? value.toISOString() : String(value);
}

function nullable(value: unknown): string | null {
  const result = text(value).trim();
  return result || null;
}

function dateOnly(value: unknown): Date {
  const valueText = text(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valueText)) throw new Error("El respaldo contiene una fecha requerida inválida.");
  return new Date(`${valueText}T00:00:00.000Z`);
}

function timestamp(value: unknown): Date {
  if (!value) return new Date();
  return value instanceof Date ? value : new Date(`${text(value).replace(" ", "T")}Z`);
}

function list(value: unknown): string[] {
  return text(value).split(/[\r\n;,]+/).map((item) => item.trim()).filter(Boolean);
}

function stateIsActive(value: unknown): boolean {
  const normalized = text(value).trim().toLocaleLowerCase("es");
  return !["inactivo", "inactiva", "anulado", "anulada", "cancelado", "cancelada", "retirado", "retirada", "cerrado", "cerrada"].includes(normalized);
}

function activityState(statusName: string | undefined): ActivityStatus {
  return statusName?.trim().toLocaleLowerCase("es") === "borrador" ? ActivityStatus.draft : ActivityStatus.active;
}

function catalogType(value: string): CatalogType | null {
  const types: Record<string, CatalogType> = {
    tipo_actividad: CatalogType.activity_type,
    sexo: CatalogType.sex,
    modalidad: CatalogType.modality,
    rango_edad: CatalogType.age_range,
    tipo_evidencia: CatalogType.evidence_type,
    estado_evidencia: CatalogType.evidence_status,
  };
  return types[value] ?? null;
}

function measurement(value: unknown): IndicatorMeasurement {
  const values: Record<string, IndicatorMeasurement> = {
    personas_unicas: IndicatorMeasurement.unique_people,
    participaciones: IndicatorMeasurement.participations,
    asistentes: IndicatorMeasurement.attendees,
    actividades: IndicatorMeasurement.activities,
    personas_nuevas: IndicatorMeasurement.new_people,
  };
  const mapped = values[text(value).trim().toLocaleLowerCase("es")];
  if (!mapped) throw new Error("El respaldo incluye un tipo de medición de indicador no compatible.");
  return mapped;
}

async function inBatches<T>(records: T[], insert: (batch: T[]) => Promise<unknown>, size = 150) {
  for (let offset = 0; offset < records.length; offset += size) await insert(records.slice(offset, offset + size));
}

async function loadLegacy(source: Pool): Promise<LegacyBackup> {
  const query = async (table: string, order = "id") => (await source.query(`SELECT * FROM public."${table}" ORDER BY "${order}"`)).rows as LegacyRow[];
  const [catalogs, projects, people, opinions, rosterGroups, rosterMemberships, manualMemberships, localGroups, indicators, activities, activityIndicators, participations, evidences] = await Promise.all([
    query("catalogos"), query("proyectos"), query("personas"), query("grupos_dictamenes"), query("grupos_padron"),
    query("membresias_padron"), query("membresias_manuales"), query("grupos"), query("indicadores"),
    query("actividades"), query("actividad_indicador", "actividad_id"), query("participaciones"), query("evidencias"),
  ]);
  return { catalogs, projects, people, opinions, rosterGroups, rosterMemberships, manualMemberships, localGroups, indicators, activities, activityIndicators, participations, evidences };
}

function buildRecords(source: LegacyBackup, adminId: string, contentHash: string) {
  const catalogMap = new Map<number, string>();
  const projectMap = new Map<number, string>();
  const personMap = new Map<number, string>();
  const opinionMap = new Map<number, string>();
  const rosterGroupMap = new Map<number, string>();
  const localGroupMap = new Map<number, string>();
  const indicatorMap = new Map<number, string>();
  const activityMap = new Map<number, string>();
  const statusNames = new Map<number, string>(source.catalogs.filter((item) => item.tipo === "estado_actividad").map((item) => [Number(item.id), text(item.nombre)]));

  const catalogs = source.catalogs.flatMap((item) => {
    const type = catalogType(text(item.tipo));
    if (!type) return [];
    const id = idFor("catalogos", item.id);
    catalogMap.set(Number(item.id), id);
    return [{ id, area, type, name: text(item.nombre).trim(), value: nullable(item.valor), sortOrder: Number(item.orden ?? 0), isActive: Boolean(item.activo), createdById: adminId, createdAt: timestamp(item.created_at) }];
  });
  const projects = source.projects.map((item) => {
    const id = idFor("proyectos", item.id); projectMap.set(Number(item.id), id);
    const code = nullable(item.codigo);
    return { id, area, name: text(item.nombre).trim(), code, implementingOrganization: text(item.organizacion_ejecutora).trim(), donor: nullable(item.donante), startDate: dateOnly(item.fecha_inicio), endDate: item.fecha_finalizacion ? dateOnly(item.fecha_finalizacion) : null, generalObjective: nullable(item.objetivo_general), targetPopulation: nullable(item.poblacion_objetivo), geographicCoverage: nullable(item.departamentos_municipios), monitoringLead: nullable(item.responsable_monitoreo), status: stateIsActive(item.estado) ? ProjectStatus.active : ProjectStatus.closed, closedAt: stateIsActive(item.estado) ? null : timestamp(item.updated_at ?? item.created_at), isBackupImported: true, createdById: adminId, createdAt: timestamp(item.created_at) };
  });
  const opinions = source.opinions.map((item) => {
    const id = idFor("grupos_dictamenes", item.id); opinionMap.set(Number(item.id), id);
    return { id, area, name: text(item.nombre).trim(), department: nullable(item.departamento), isBackupImported: true, createdById: adminId, createdAt: timestamp(item.created_at) };
  });
  const rosterGroups = source.rosterGroups.map((item) => {
    const id = idFor("grupos_padron", item.id); rosterGroupMap.set(Number(item.id), id);
    return { id, area, recordId: text(item.record_id).trim(), profileType: nullable(item.tipo_perfil), organizationType: nullable(item.tipo_organizacion), adjustedDepartment: nullable(item.departamento_ajustado), department: nullable(item.departamento), technician: nullable(item.tecnico), municipality: nullable(item.municipio), village: nullable(item.aldea), hamlet: nullable(item.caserio), representative: nullable(item.representante), representativeNationalId: nullable(item.dni_representante), representativePhone: nullable(item.telefono_representante), opinionName: nullable(item.nombre_dictamen), createdAt: timestamp(item.created_at) };
  });
  const people = source.people.map((item) => {
    const id = idFor("personas", item.id); personMap.set(Number(item.id), id);
    const sexCatalogId = item.sexo_id === null ? null : catalogMap.get(Number(item.sexo_id));
    if (item.sexo_id !== null && !sexCatalogId) throw new Error("Una persona referencia un catálogo de sexo que no se pudo mapear.");
    return { id, area, personCode: text(item.id_persona).trim(), firstNames: text(item.nombres).trim(), lastNames: text(item.apellidos).trim(), nationalId: nullable(item.dni), sexCatalogId: sexCatalogId ?? null, birthDate: item.fecha_nacimiento ? dateOnly(item.fecha_nacimiento) : null, ethnicGroup: nullable(item.pueblo_etnia), disability: nullable(item.discapacidad), phone: nullable(item.telefono), email: nullable(item.correo), department: nullable(item.departamento), municipality: nullable(item.municipio), village: nullable(item.aldea), hamlet: nullable(item.caserio), community: nullable(item.comunidad), organization: nullable(item.organizacion), jobRole: nullable(item.cargo_rol), status: stateIsActive(item.estado) ? PersonStatus.active : PersonStatus.inactive, observations: nullable(item.observaciones), createdById: adminId, createdAt: timestamp(item.created_at) };
  });
  const rosterImportId = idFor("roster_import", contentHash);
  const rosterImport = { id: rosterImportId, area, contentHash, fileName: importSource, totalRows: source.rosterMemberships.length, importedRows: source.rosterMemberships.length, skippedRows: 0, importedById: adminId };
  const rosterMemberships = source.rosterMemberships.map((item) => {
    const personId = personMap.get(Number(item.persona_id)); const rosterGroupId = rosterGroupMap.get(Number(item.grupo_padron_id));
    if (!personId || !rosterGroupId) throw new Error("Una membresía de padrón referencia datos que no se pudieron mapear.");
    return { id: idFor("membresias_padron", item.id), area, personId, rosterGroupId, importId: rosterImportId, sourceRow: Number(item.fila_fuente), memberName: nullable(item.nombre_grupo_miembro), organizationType: nullable(item.tipo_organizacion), capturedName: nullable(item.nombre_capturado), reportedAge: item.edad_reportada === null ? null : Number(item.edad_reportada), reportedAgeGroup: nullable(item.grupo_edad_reportado), socialGroup: nullable(item.grupo_social), beneficiaryCategory: nullable(item.categoria_beneficiario), createdAt: timestamp(item.created_at) };
  });
  const manualMemberships = source.manualMemberships.map((item) => {
    const personId = personMap.get(Number(item.persona_id)); const rosterGroupId = rosterGroupMap.get(Number(item.grupo_padron_id));
    if (!personId || !rosterGroupId) throw new Error("Una membresía manual referencia datos que no se pudieron mapear.");
    return { id: idFor("membresias_manuales", item.id), area, personId, rosterGroupId, memberName: nullable(item.nombre_grupo_miembro), status: RegistryRecordStatus.active, createdById: adminId, createdAt: timestamp(item.created_at) };
  });
  const indicators = source.indicators.map((item) => {
    const id = idFor("indicadores", item.id); indicatorMap.set(Number(item.id), id);
    const projectId = item.proyecto_id === null ? null : projectMap.get(Number(item.proyecto_id));
    const sexCatalogId = item.sexo_id === null ? null : catalogMap.get(Number(item.sexo_id));
    if (item.proyecto_id !== null && !projectId) throw new Error("Un indicador referencia un proyecto que no se pudo mapear.");
    if (item.sexo_id !== null && !sexCatalogId) throw new Error("Un indicador referencia un catálogo que no se pudo mapear.");
    return { id, area, name: text(item.nombre).trim(), unit: text(item.unidad_medida).trim(), target: text(item.meta ?? "0"), description: nullable(item.descripcion), measurement: measurement(item.tipo_medicion), sexCatalogId: sexCatalogId ?? null, projectId: projectId ?? null, sortOrder: Number(item.orden ?? 0), isActive: Boolean(item.activo), isBackupImported: true, createdById: adminId, createdAt: timestamp(item.created_at) };
  });
  const localGroups = source.localGroups.map((item) => {
    const id = idFor("grupos", item.id); localGroupMap.set(Number(item.id), id);
    const projectId = item.proyecto_id === null ? null : projectMap.get(Number(item.proyecto_id));
    const opinionId = item.grupo_dictamen_id === null ? null : opinionMap.get(Number(item.grupo_dictamen_id));
    if (item.proyecto_id !== null && !projectId) throw new Error("Un grupo referencia un proyecto que no se pudo mapear.");
    if (item.grupo_dictamen_id !== null && !opinionId) throw new Error("Un grupo referencia un dictamen que no se pudo mapear.");
    return { id, area, name: text(item.nombre).trim(), projectId: projectId ?? null, opinionId: opinionId ?? null, department: nullable(item.departamento), municipality: nullable(item.municipio), village: nullable(item.aldea), hamlet: nullable(item.caserio), community: nullable(item.comunidad), observations: nullable(item.observaciones), status: stateIsActive(item.estado) ? RegistryRecordStatus.active : RegistryRecordStatus.inactive, createdById: adminId, createdAt: timestamp(item.created_at) };
  });
  const activities = source.activities.map((item) => {
    const id = idFor("actividades", item.id); activityMap.set(Number(item.id), id);
    const projectId = projectMap.get(Number(item.proyecto_id));
    const typeCatalogId = item.tipo_actividad_id === null ? null : catalogMap.get(Number(item.tipo_actividad_id));
    const modalityCatalogId = item.modalidad_id === null ? null : catalogMap.get(Number(item.modalidad_id));
    const rosterGroupId = item.grupo_padron_id === null ? null : rosterGroupMap.get(Number(item.grupo_padron_id));
    if (!projectId || (item.tipo_actividad_id !== null && !typeCatalogId) || (item.modalidad_id !== null && !modalityCatalogId) || (item.grupo_padron_id !== null && !rosterGroupId)) throw new Error("Una actividad referencia datos que no se pudieron mapear.");
    return { id, area, activityCode: text(item.id_actividad).trim(), projectId, rosterGroupId: rosterGroupId ?? null, activityDate: dateOnly(item.fecha), startTime: nullable(item.hora_inicio)?.slice(0, 5) ?? null, endTime: nullable(item.hora_finalizacion)?.slice(0, 5) ?? null, leadTechnician: text(item.responsable_tecnico).trim(), fieldTechnicians: list(item.otros_tecnicos), typeCatalogId: typeCatalogId ?? null, component: nullable(item.componente), result: nullable(item.resultado), operationalPlanActivity: nullable(item.actividad_poa), thematicArea: nullable(item.area_tematica), topic: nullable(item.tema), subtopic: nullable(item.subtema), modalityCatalogId: modalityCatalogId ?? null, methodology: nullable(item.metodologia), department: nullable(item.departamento), municipality: nullable(item.municipio), village: nullable(item.aldea), hamlet: nullable(item.caserio), community: nullable(item.comunidad), microbasin: nullable(item.microcuenca), latitude: item.latitud === null ? null : Number(item.latitud), longitude: item.longitud === null ? null : Number(item.longitud), objective: nullable(item.objetivo), description: nullable(item.descripcion), observations: nullable(item.observaciones), status: activityState(statusNames.get(Number(item.estado_id))), createdById: adminId, createdAt: timestamp(item.created_at) };
  });
  const activityIndicatorPairs = new Map<string, { id: string; area: ProgramArea; activityId: string; indicatorId: string }>();
  for (const row of source.activityIndicators) {
    const activityId = activityMap.get(Number(row.actividad_id)); const indicatorId = indicatorMap.get(Number(row.indicador_id));
    if (!activityId || !indicatorId) throw new Error("Una relación actividad/indicador no se pudo mapear.");
    const pair = `${activityId}:${indicatorId}`;
    activityIndicatorPairs.set(pair, { id: idFor("actividad_indicador", pair), area, activityId, indicatorId });
  }
  for (const row of source.activities) if (row.indicador_id !== null) {
    const activityId = activityMap.get(Number(row.id)); const indicatorId = indicatorMap.get(Number(row.indicador_id));
    if (!activityId || !indicatorId) throw new Error("Una actividad referencia un indicador que no se pudo mapear.");
    const pair = `${activityId}:${indicatorId}`;
    activityIndicatorPairs.set(pair, { id: idFor("actividad_indicador", pair), area, activityId, indicatorId });
  }
  const participations = source.participations.map((item) => {
    const activityId = activityMap.get(Number(item.actividad_id)); const personId = personMap.get(Number(item.persona_id));
    if (!activityId || !personId) throw new Error("Una participación referencia datos que no se pudieron mapear.");
    return { id: idFor("participaciones", item.id), area, participationCode: text(item.id_participacion).trim(), activityId, personId, participationDate: dateOnly(item.fecha_participacion), attended: Boolean(item.asistio), signatureRecorded: Boolean(item.firma_registrada), duplicateConfirmed: Boolean(item.duplicado_confirmado), duplicateReason: null, status: stateIsActive(item.estado) ? ParticipationStatus.active : ParticipationStatus.cancelled, organization: nullable(item.organizacion), jobRole: nullable(item.cargo_rol), observations: nullable(item.observaciones), createdById: adminId, createdAt: timestamp(item.created_at) };
  });
  const evidences = source.evidences.map((item) => {
    const activityId = activityMap.get(Number(item.actividad_id));
    if (!activityId) throw new Error("Una evidencia referencia una actividad que no se pudo mapear.");
    const originalName = nullable(item.archivo_nombre);
    const missingFileNote = item.archivo_path ? "El archivo adjunto no está incluido en el respaldo SQL." : null;
    const observations = [nullable(item.observaciones), missingFileNote].filter(Boolean).join("\n\n") || null;
    return { id: idFor("evidencias", item.id), area, activityId, name: text(item.nombre).trim(), type: text(item.tipo).trim(), reviewStatus: text(item.estado).trim().toLocaleLowerCase("es") === "completa" ? EvidenceReviewStatus.complete : EvidenceReviewStatus.pending, storageKey: null, originalName, mimeType: null, fileSize: item.archivo_tamano === null ? null : BigInt(item.archivo_tamano), externalUrl: nullable(item.enlace), observations, isVoided: Boolean(item.anulada), createdById: adminId, createdAt: timestamp(item.created_at) };
  });
  return { catalogs, projects, people, opinions, rosterGroups, rosterImport, rosterMemberships, manualMemberships, indicators, localGroups, activities, activityIndicators: [...activityIndicatorPairs.values()], participations, evidences };
}

async function assertTargetEmpty(prisma: PrismaClient) {
  const counts = await Promise.all([
    prisma.project.count({ where: { area } }), prisma.catalogItem.count({ where: { area } }), prisma.person.count({ where: { area } }),
    prisma.activity.count({ where: { area } }), prisma.localGroup.count({ where: { area } }), prisma.groupOpinion.count({ where: { area } }),
    prisma.indicator.count({ where: { area } }), prisma.rosterGroup.count({ where: { area } }), prisma.rosterImport.count({ where: { area } }),
    prisma.participation.count({ where: { area } }), prisma.evidence.count({ where: { area } }),
  ]);
  const names = ["projects", "catalogs", "people", "activities", "groups", "group opinions", "indicators", "roster groups", "roster imports", "participations", "evidences"];
  const existing = counts.flatMap((count, index) => count ? [`${names[index]}=${count}`] : []);
  if (existing.length) throw new Error(`La importación inicial requiere tablas CADE vacías; se encontraron ${existing.join(", ")}. No se modificó la base.`);
}

async function insertAll(tx: Prisma.TransactionClient, records: ReturnType<typeof buildRecords>) {
  await inBatches(records.catalogs, (data) => tx.catalogItem.createMany({ data }));
  await inBatches(records.projects, (data) => tx.project.createMany({ data }));
  await inBatches(records.opinions, (data) => tx.groupOpinion.createMany({ data }));
  await inBatches(records.people, (data) => tx.person.createMany({ data }));
  await inBatches(records.rosterGroups, (data) => tx.rosterGroup.createMany({ data }));
  await tx.rosterImport.create({ data: records.rosterImport });
  await inBatches(records.rosterMemberships, (data) => tx.rosterMembership.createMany({ data }));
  await inBatches(records.manualMemberships, (data) => tx.manualRosterMembership.createMany({ data }));
  await inBatches(records.indicators, (data) => tx.indicator.createMany({ data }));
  await inBatches(records.localGroups, (data) => tx.localGroup.createMany({ data }));
  await inBatches(records.activities, (data) => tx.activity.createMany({ data }));
  await inBatches(records.activityIndicators, (data) => tx.activityIndicator.createMany({ data }));
  await inBatches(records.participations, (data) => tx.participation.createMany({ data }));
  await inBatches(records.evidences, (data) => tx.evidence.createMany({ data }));
}

async function restoreEvidenceFiles() {
  const sourceArg = process.argv[process.argv.indexOf("--restore-evidence-files") + 1];
  if (!sourceArg || sourceArg.startsWith("--")) throw new Error("Indica la carpeta privada de Laravel.");
  const root = await realpath(sourceArg);
  const sql = execFileSync("pg_restore", ["--data-only", "--table=evidencias", "--file=-", BACKUP_PATH], { encoding: "utf8" });
  const copy = sql.match(/^COPY public\.evidencias \(([^)]+)\) FROM stdin;\r?\n([\s\S]*?)^\\\.\r?$/m);
  if (!copy) throw new Error("El respaldo no contiene la tabla de evidencias.");
  const columns = copy[1].split(", ");
  const apply = process.argv.includes("--apply");
  const databaseUrl = process.env.DATABASE_URL;
  if (apply && !databaseUrl) throw new Error("Configura DATABASE_URL para recuperar los adjuntos.");
  const prisma = apply && databaseUrl ? new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) }) : null;
  const storage = new PrivateEvidenceStorage(process.env.EVIDENCE_STORAGE_PATH, "evidence");
  const counts = { available: 0, unavailable: 0, restored: 0, skipped: 0 };
  try {
    for (const line of copy[2].trimEnd().split(/\r?\n/)) {
      const fields = line.split("\t");
      const legacyPath = fields[columns.indexOf("archivo_path")];
      if (!legacyPath || legacyPath === "\\N" || fields[columns.indexOf("anulada")] === "t") continue;
      const sourcePath = await realpath(resolve(root, legacyPath.replace(/\\([\\])/g, "$1"))).catch(() => null);
      const localPath = sourcePath && relative(root, sourcePath);
      if (!sourcePath || !localPath || isAbsolute(localPath) || localPath === ".." || localPath.startsWith(`..${sep}`)) {
        counts.unavailable++;
        continue;
      }
      const id = idFor("evidencias", fields[columns.indexOf("id")]);
      const activityId = idFor("actividades", fields[columns.indexOf("actividad_id")]);
      const originalName = safeOriginalName(basename(sourcePath));
      const bytes = await readFile(sourcePath);
      let file;
      try { file = detectFile({ originalname: originalName, mimetype: "", size: bytes.length, buffer: bytes }); }
      catch { counts.unavailable++; continue; }
      counts.available++;
      if (!prisma) continue;
      const where = { id, activityId, area, storageKey: null, isVoided: false };
      if (!await prisma.evidence.findFirst({ where, select: { id: true } })) { counts.skipped++; continue; }
      const storageKey = `${randomUUID()}${file.extension}`;
      await storage.write(storageKey, bytes);
      try {
        const result = await prisma.evidence.updateMany({
          where,
          data: { storageKey, mimeType: file.mimeType, fileSize: BigInt(bytes.length) },
        });
        if (result.count) counts.restored++;
        else { await storage.remove(storageKey); counts.skipped++; }
      } catch (error) {
        await storage.remove(storageKey).catch(() => undefined);
        throw error;
      }
    }
  } finally {
    await prisma?.$disconnect();
  }
  console.log(JSON.stringify({ mode: apply ? "restored" : "preview", ...counts }));
}

async function main() {
  if (process.argv.includes("--restore-evidence-files")) return restoreEvidenceFiles();
  if (process.env.DATABASE_URL === undefined || process.env.POSTGRES_PASSWORD === undefined) throw new Error("Configura DATABASE_URL y POSTGRES_PASSWORD en apps/api/.env.");
  const backupBytes = await readFile(BACKUP_PATH);
  const contentHash = createHash("sha256").update(backupBytes).digest("hex");
  const sourceUrl = new URL(`postgresql://dcm_dev:${encodeURIComponent(process.env.POSTGRES_PASSWORD)}@127.0.0.1:5433/${STAGING_DATABASE}`);
  const source = new Pool({ connectionString: sourceUrl.toString(), max: 2 });
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    const sourceData = await loadLegacy(source);
    const admin = await prisma.user.findFirst({ where: { area, role: UserRole.administrador, isActive: true }, select: { id: true } });
    if (!admin) throw new Error("No existe una cuenta administradora CADE activa. No se modificó la base.");
    const records = buildRecords(sourceData, admin.id, contentHash);
    const summary = Object.fromEntries(Object.entries(records).map(([key, value]) => [key, Array.isArray(value) ? value.length : key === "rosterImport" ? 1 : undefined]).filter(([, value]) => value !== undefined));
    if (!process.argv.includes("--apply")) {
      await assertTargetEmpty(prisma);
      console.log(JSON.stringify({ mode: "preview", source: importSource, sha256: contentHash, counts: summary, adminOnly: ["projects", "groups", "indicators", "activities", "participations", "evidences"], sharedWithStandardUsers: ["people via roster membership"], attachmentFilesInDump: 0 }));
      console.log("Vista previa completada. La base CADE no fue modificada. Para importar, ejecuta con --apply.");
      return;
    }
    const alreadyImported = await prisma.rosterImport.findFirst({ where: { area, contentHash }, select: { id: true, importedRows: true } });
    if (alreadyImported) {
      console.log(JSON.stringify({ mode: "already-imported", importedRows: alreadyImported.importedRows }));
      return;
    }
    await assertTargetEmpty(prisma);
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`LOCK TABLE people, activities IN SHARE ROW EXCLUSIVE MODE`;
      await insertAll(tx, records);
      await tx.$executeRaw`SELECT reserve_cade_registry_codes()`;
      await tx.auditLog.create({ data: { area, actorId: admin.id, entityType: "backup", entityId: records.rosterImport.id, action: "imported", fields: Object.entries(summary).map(([key, value]) => `${key}:${String(value)}`) } });
    }, { timeout: 120_000, maxWait: 15_000 });
    console.log(JSON.stringify({ mode: "imported", source: importSource, counts: summary, scope: "CADE", owner: "administrator" }));
  } finally {
    await source.end();
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "La importación del respaldo CADE falló.");
  process.exitCode = 1;
});
