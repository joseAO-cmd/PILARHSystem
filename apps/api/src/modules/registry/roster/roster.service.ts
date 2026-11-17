import { ConflictException, ForbiddenException, Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PersonStatus, RegistryRecordStatus, UserRole } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { AuditLogService } from "../common/audit-log.service.js";
import { opaqueCode } from "../common/access-filters.js";
import type { EvidenceUpload } from "../evidences/evidences.service.js";
import type { ManualRosterMembershipWriteDto, RosterPeopleQueryDto } from "../registry.dto.js";

export const MAX_ROSTER_SIZE = 25 * 1024 * 1024;
const MAX_ROSTER_ROWS = 20_000;
const REQUIRED_HEADERS = ["record_id", "first_names", "last_names", "national_id"] as const;
const OPTIONAL_HEADERS = ["profile_type", "organization_type", "adjusted_department", "department", "technician", "municipality", "village", "hamlet", "representative", "representative_national_id", "representative_phone", "opinion_name", "member_name", "captured_name", "reported_age", "reported_age_group", "social_group", "beneficiary_category"] as const;
const ALLOWED_HEADERS = new Set<string>([...REQUIRED_HEADERS, ...OPTIONAL_HEADERS]);

type CsvRow = { line: number; data: Record<string, string> };
type ParsedRoster = { headers: string[]; rows: CsvRow[]; errors: { row: number; code: string }[]; hash: string; bytes: Buffer };

@Injectable()
export class RosterService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditLogService) {}

  async preview(principal: AuthenticatedPrincipal, file: EvidenceUpload) {
    this.assertAdmin(principal);
    const parsed = this.parse(file);
    const existing = await this.prisma.rosterImport.findFirst({ where: { area: principal.area, contentHash: parsed.hash }, select: { id: true, createdAt: true, importedRows: true } });
    const requiredMissing = REQUIRED_HEADERS.filter((header) => !parsed.headers.includes(header));
    const errors = [...parsed.errors, ...requiredMissing.map(() => ({ row: 1, code: "missing_required_column" }))];
    const seenNationalIds = new Set<string>();
    const malformedLines = new Set(parsed.errors.map((issue) => issue.row));
    let validRows = 0;
    if (requiredMissing.length === 0 && parsed.rows.length <= MAX_ROSTER_ROWS) {
      for (const row of parsed.rows) {
        if (malformedLines.has(row.line) || !row.data.record_id || !row.data.first_names || !row.data.last_names || !row.data.national_id) {
          errors.push({ row: row.line, code: "missing_required_value" });
          continue;
        }
        const normalizedId = row.data.national_id.trim().toUpperCase();
        if (seenNationalIds.has(normalizedId)) { errors.push({ row: row.line, code: "duplicate_national_id_in_file" }); continue; }
        seenNationalIds.add(normalizedId);
        const age = row.data.reported_age;
        if (age && (!/^\d{1,3}$/.test(age) || Number(age) > 120)) { errors.push({ row: row.line, code: "invalid_reported_age" }); continue; }
        validRows++;
      }
    }
    if (parsed.rows.length > MAX_ROSTER_ROWS) errors.push({ row: 0, code: "row_limit_exceeded" });
    return {
      fileName: safeFileName(file.originalname), byteSize: file.size, contentHash: parsed.hash,
      requiredColumns: REQUIRED_HEADERS, optionalColumns: OPTIONAL_HEADERS,
      totalRows: parsed.rows.length, validRows, invalidRows: parsed.rows.length - validRows,
      errors: errors.slice(0, 200), alreadyImported: existing ? { importedAt: existing.createdAt, importedRows: existing.importedRows } : null,
    };
  }

  async confirm(principal: AuthenticatedPrincipal, file: EvidenceUpload, contentHash: string) {
    this.assertAdmin(principal);
    const parsed = this.parse(file);
    if (parsed.hash !== contentHash) throw new ConflictException("El CSV cambió desde la vista previa. Vuelve a validarlo antes de importar.");
    const previous = await this.prisma.rosterImport.findFirst({ where: { area: principal.area, contentHash }, select: { id: true, totalRows: true, importedRows: true, skippedRows: true, createdAt: true } });
    if (previous) return { alreadyImported: true, ...previous };
    const requiredMissing = REQUIRED_HEADERS.filter((header) => !parsed.headers.includes(header));
    if (requiredMissing.length) throw new ConflictException("Faltan columnas obligatorias. Consulta la plantilla y vuelve a validar el archivo.");
    if (parsed.rows.length > MAX_ROSTER_ROWS) throw new ConflictException("El archivo supera el límite de 20,000 filas.");
    const validRows: CsvRow[] = [];
    const invalidCodes: { row: number; code: string }[] = [...parsed.errors];
    const malformedLines = new Set(parsed.errors.map((issue) => issue.row));
    const identifiers = new Set<string>();
    for (const row of parsed.rows) {
      const value = row.data;
      const ageValid = !value.reported_age || (/^\d{1,3}$/.test(value.reported_age) && Number(value.reported_age) <= 120);
      if (malformedLines.has(row.line) || !value.record_id || !value.first_names || !value.last_names || !value.national_id) { invalidCodes.push({ row: row.line, code: "missing_required_value" }); continue; }
      const nationalId = value.national_id.trim().toUpperCase();
      if (!ageValid) { invalidCodes.push({ row: row.line, code: "invalid_reported_age" }); continue; }
      if (identifiers.has(nationalId)) { invalidCodes.push({ row: row.line, code: "duplicate_national_id_in_file" }); continue; }
      identifiers.add(nationalId);
      validRows.push(row);
    }
    return this.prisma.$transaction(async (tx) => {
      const importJob = await tx.rosterImport.create({ data: { area: principal.area, contentHash, fileName: safeFileName(file.originalname), totalRows: parsed.rows.length, importedRows: 0, skippedRows: parsed.rows.length, importedById: principal.id } });
      let importedRows = 0;
      for (const row of validRows) {
        const value = row.data;
        const nationalId = value.national_id.trim().toUpperCase();
        const rosterGroup = await tx.rosterGroup.upsert({
          where: { area_recordId: { area: principal.area, recordId: value.record_id } },
          create: { area: principal.area, recordId: value.record_id, profileType: nullable(value.profile_type), organizationType: nullable(value.organization_type), adjustedDepartment: nullable(value.adjusted_department), department: nullable(value.department), technician: nullable(value.technician), municipality: nullable(value.municipality), village: nullable(value.village), hamlet: nullable(value.hamlet), representative: nullable(value.representative), representativeNationalId: nullable(value.representative_national_id), representativePhone: nullable(value.representative_phone), opinionName: nullable(value.opinion_name) },
          update: { profileType: nullable(value.profile_type), organizationType: nullable(value.organization_type), adjustedDepartment: nullable(value.adjusted_department), department: nullable(value.department), technician: nullable(value.technician), municipality: nullable(value.municipality), village: nullable(value.village), hamlet: nullable(value.hamlet), representative: nullable(value.representative), representativeNationalId: nullable(value.representative_national_id), representativePhone: nullable(value.representative_phone), opinionName: nullable(value.opinion_name) },
          select: { id: true },
        });
        let person = await tx.person.findFirst({ where: { area: principal.area, nationalId }, select: { id: true } });
        if (!person) {
          person = await tx.person.create({ data: { area: principal.area, personCode: opaqueCode("P"), firstNames: value.first_names.trim(), lastNames: value.last_names.trim(), nationalId, status: PersonStatus.active, createdById: principal.id }, select: { id: true } });
        }
        const existingMembership = await tx.rosterMembership.findFirst({ where: { personId: person.id, area: principal.area }, select: { id: true } });
        const existingManual = await tx.manualRosterMembership.findFirst({ where: { personId: person.id, area: principal.area }, select: { id: true } });
        if (existingMembership || existingManual) { invalidCodes.push({ row: row.line, code: "membership_already_exists" }); continue; }
        await tx.rosterMembership.create({ data: { area: principal.area, personId: person.id, rosterGroupId: rosterGroup.id, importId: importJob.id, sourceRow: row.line, memberName: nullable(value.member_name), organizationType: nullable(value.organization_type), capturedName: nullable(value.captured_name), reportedAge: value.reported_age ? Number(value.reported_age) : null, reportedAgeGroup: nullable(value.reported_age_group), socialGroup: nullable(value.social_group), beneficiaryCategory: nullable(value.beneficiary_category) } });
        importedRows++;
      }
      const skippedRows = parsed.rows.length - importedRows;
      const finalized = await tx.rosterImport.update({ where: { id: importJob.id }, data: { importedRows, skippedRows } });
      await this.audit.record(tx, principal, "roster_import", importJob.id, "completed", ["fileName", "contentHash", "totalRows", "importedRows", "skippedRows"]);
      return { alreadyImported: false, id: finalized.id, totalRows: finalized.totalRows, importedRows, skippedRows, createdAt: finalized.createdAt, rowIssues: invalidCodes.slice(0, 200) };
    }, { timeout: 120_000 });
  }

  history(principal: AuthenticatedPrincipal) {
    this.assertAdmin(principal);
    return this.prisma.rosterImport.findMany({ where: { area: principal.area }, select: { id: true, fileName: true, totalRows: true, importedRows: true, skippedRows: true, createdAt: true, contentHash: true }, orderBy: { createdAt: "desc" }, take: 100 });
  }

  async listGroups(principal: AuthenticatedPrincipal) {
    this.assertCade(principal);
    return this.prisma.rosterGroup.findMany({ where: { area: principal.area }, select: { id: true, recordId: true, organizationType: true, department: true, municipality: true, village: true, opinionName: true, _count: { select: { memberships: true } } }, orderBy: [{ recordId: "asc" }], take: 2000 });
  }

  async searchPeople(principal: AuthenticatedPrincipal, query: RosterPeopleQueryDto) {
    this.assertAdmin(principal);
    const search = query.search?.trim();
    if (!search || search.length < 2) return [];
    return this.prisma.person.findMany({
      where: { area: principal.area, status: PersonStatus.active, OR: [
        { personCode: { contains: search, mode: "insensitive" } },
        { firstNames: { contains: search, mode: "insensitive" } },
        { lastNames: { contains: search, mode: "insensitive" } },
      ] },
      select: { id: true, personCode: true, firstNames: true, lastNames: true },
      orderBy: [{ lastNames: "asc" }, { firstNames: "asc" }], take: 20,
    });
  }

  async listMemberships(principal: AuthenticatedPrincipal, groupId: string) {
    this.assertCade(principal);
    const group = await this.prisma.rosterGroup.findFirst({ where: { id: groupId, area: principal.area }, select: { id: true } });
    if (!group) throw new ConflictException("No se encontró el grupo del padrón en CADE.");
    const [imported, manual] = await Promise.all([
      this.prisma.rosterMembership.findMany({ where: { rosterGroupId: groupId, area: principal.area, person: { is: { status: PersonStatus.active } } }, select: { id: true, memberName: true, sourceRow: true, reportedAge: true, createdAt: true, person: { select: { id: true, personCode: true, firstNames: true, lastNames: true, nationalId: true, organization: true, birthDate: true } } }, orderBy: [{ person: { lastNames: "asc" } }] }),
      this.prisma.manualRosterMembership.findMany({ where: { rosterGroupId: groupId, area: principal.area, status: RegistryRecordStatus.active, person: { is: { status: PersonStatus.active } } }, select: { id: true, memberName: true, createdAt: true, person: { select: { id: true, personCode: true, firstNames: true, lastNames: true, nationalId: true, organization: true, birthDate: true } } }, orderBy: [{ person: { lastNames: "asc" } }] }),
    ]);
    return [
      ...imported.map((membership) => ({ ...membership, source: "imported" as const })),
      ...manual.map((membership) => ({ ...membership, source: "manual" as const, sourceRow: null, reportedAge: null })),
    ].sort((left, right) => `${left.person.lastNames} ${left.person.firstNames}`.localeCompare(`${right.person.lastNames} ${right.person.firstNames}`, "es"));
  }

  async addManualMembership(principal: AuthenticatedPrincipal, groupId: string, input: ManualRosterMembershipWriteDto) {
    this.assertAdmin(principal);
    const [group, person, imported, existing] = await Promise.all([
      this.prisma.rosterGroup.findFirst({ where: { id: groupId, area: principal.area }, select: { id: true } }),
      this.prisma.person.findFirst({ where: { id: input.personId, area: principal.area, status: PersonStatus.active }, select: { id: true } }),
      this.prisma.rosterMembership.findFirst({ where: { personId: input.personId, area: principal.area }, select: { id: true } }),
      this.prisma.manualRosterMembership.findFirst({ where: { personId: input.personId, area: principal.area }, select: { id: true, status: true } }),
    ]);
    if (!group || !person) throw new ConflictException("Selecciona un grupo y una persona activa de CADE.");
    if (imported) throw new ConflictException("La persona ya pertenece a un padrón importado; no se puede duplicar como asociación manual.");
    if (existing?.status === RegistryRecordStatus.active) throw new ConflictException("La persona ya tiene una asociación manual activa.");
    return this.prisma.$transaction(async (tx) => {
      const membership = existing
        ? await tx.manualRosterMembership.update({ where: { id: existing.id }, data: { rosterGroupId: groupId, memberName: input.memberName?.trim() || null, status: RegistryRecordStatus.active } })
        : await tx.manualRosterMembership.create({ data: { area: principal.area, rosterGroupId: groupId, personId: person.id, memberName: input.memberName?.trim() || null, createdById: principal.id } });
      await this.audit.record(tx, principal, "manual_roster_membership", membership.id, existing ? "reactivated" : "created", ["rosterGroupId", "personId", "memberName", "status"]);
      return membership;
    });
  }

  async deactivateManualMembership(principal: AuthenticatedPrincipal, groupId: string, membershipId: string) {
    this.assertAdmin(principal);
    const existing = await this.prisma.manualRosterMembership.findFirst({ where: { id: membershipId, rosterGroupId: groupId, area: principal.area, status: RegistryRecordStatus.active }, select: { id: true } });
    if (!existing) throw new ConflictException("No se encontró la asociación manual activa.");
    return this.prisma.$transaction(async (tx) => {
      const membership = await tx.manualRosterMembership.update({ where: { id: existing.id }, data: { status: RegistryRecordStatus.inactive } });
      await this.audit.record(tx, principal, "manual_roster_membership", membership.id, "deactivated", ["status"]);
      return membership;
    });
  }

  private parse(file: EvidenceUpload): ParsedRoster {
    if (!file || file.size > MAX_ROSTER_SIZE) throw new ConflictException("El padrón debe ser un CSV UTF-8 de máximo 25 MB.");
    if (!file.originalname.toLowerCase().endsWith(".csv") || !["text/csv", "application/vnd.ms-excel", "application/csv", "text/plain", "application/octet-stream"].includes(file.mimetype)) throw new ConflictException("Sólo se admite un archivo .csv en UTF-8.");
    const text = file.buffer.toString("utf8");
    if (text.includes("\uFFFD")) throw new ConflictException("El archivo no parece estar codificado en UTF-8. Guárdalo como CSV UTF-8.");
    const records = parseCsv(text.replace(/^\uFEFF/, ""));
    if (records.length < 1) throw new ConflictException("El CSV está vacío o no contiene encabezados.");
    const headers = records[0].map((header) => header.trim().toLowerCase());
    if (new Set(headers).size !== headers.length || headers.some((header) => !ALLOWED_HEADERS.has(header))) throw new ConflictException("El CSV contiene encabezados repetidos o no reconocidos. Descarga la plantilla de columnas.");
    const errors = records.slice(1).flatMap((record, index) => record.length === headers.length ? [] : [{ row: index + 2, code: "wrong_column_count" }]);
    const rows = records.slice(1).map((record, index) => ({ line: index + 2, data: Object.fromEntries(headers.map((header, cell) => [header, (record[cell] ?? "").trim()])) })).filter((row) => Object.values(row.data).some(Boolean));
    return { headers, rows, errors, hash: createHash("sha256").update(file.buffer).digest("hex"), bytes: file.buffer };
  }

  private assertAdmin(principal: AuthenticatedPrincipal) {
    if (principal.area !== "CADE" || principal.role !== UserRole.administrador) throw new ForbiddenException("La importación de padrón está habilitada sólo para administración de CADE.");
  }

  private assertCade(principal: AuthenticatedPrincipal) {
    if (principal.area !== "CADE") throw new ForbiddenException("El padrón de CADE sólo está disponible dentro del ámbito CADE.");
  }
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field.length === 0) quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      row.push(field); field = "";
      if (row.some((cell) => cell.length)) rows.push(row);
      row = [];
    } else field += char;
  }
  if (quoted) throw new ConflictException("El CSV contiene una comilla sin cerrar.");
  if (field.length || row.length) { row.push(field); if (row.some((cell) => cell.length)) rows.push(row); }
  return rows;
}

function nullable(value?: string) { return value?.trim() || null; }
function safeFileName(value: string) { return value.replace(/[\\/\r\n\u0000-\u001f]/g, "_").slice(0, 240) || "padron.csv"; }
