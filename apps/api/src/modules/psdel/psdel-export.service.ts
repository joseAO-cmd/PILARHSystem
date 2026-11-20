import { PsdelRecordAccessService } from "./psdel-record-access.service.js";
import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { toCsv } from "../../infrastructure/files/csv.js";
import type { ListPsdelQueryDto } from "./psdel.dto.js";
import { PsdelPrismaService } from "../../infrastructure/database/psdel-prisma.service.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import { PsdelService } from "./psdel.service.js";

@Injectable()
export class PsdelExportService {
  constructor(private readonly psdel: PsdelPrismaService, private readonly records: PsdelService, private readonly access: PsdelRecordAccessService) {}

  async exportCsv(principal: AuthenticatedPrincipal, dataset: string, query: ListPsdelQueryDto) {
    this.access.assertArea(principal);
    if (principal.generalAnalysis && dataset !== "sessions" && dataset !== "attendance") throw new ForbiddenException("Esta exportación no pertenece a los reportes de Educación Financiera.");
    const search = query.search.trim();
    let rows: Array<Record<string, unknown>>;
    let fileName: string;
    if (["gags", "gag-reports", "pgags", "retired-groups"].includes(dataset)) this.access.assertModule(principal, "gag");
    if (dataset === "gags") {
      fileName = "psdel-gags.csv";
      rows = await this.psdel.gagGroup.findMany({ where: { AND: [...(search ? [{ OR: [{ name: { contains: search, mode: "insensitive" as const } }, { municipality: { contains: search, mode: "insensitive" as const } }] }] : [])] }, orderBy: { name: "asc" }, take: 5000, select: { name: true, municipality: true, community: true, meetingDay: true, meetingTime: true, startedAt: true, lifeYears: true, womenCount: true, girlsCount: true, boysCount: true, weeklySavingsQuota: true, representatives: true, volunteer: true, status: true } }) as unknown as Array<Record<string, unknown>>;
    } else if (dataset === "gag-reports") {
      fileName = "psdel-informes-gag.csv";
      rows = await this.psdel.gagQuarterReport.findMany({ where: { ...(query.year ? { year: query.year } : {}), ...(query.quarter ? { quarter: query.quarter } : {}), gagGroup: { is: { AND: [...(search ? [{ OR: [{ name: { contains: search, mode: "insensitive" as const } }, { municipality: { contains: search, mode: "insensitive" as const } }] }] : [])] } } }, orderBy: [{ year: "desc" }, { quarter: "desc" }], take: 5000, include: { gagGroup: { select: { name: true, municipality: true } }, months: { orderBy: { month: "asc" } } } }) as unknown as Array<Record<string, unknown>>;
    } else if (dataset === "pgags") {
      fileName = "psdel-pgags.csv";
      rows = await this.psdel.pgag.findMany({ where: { AND: [...(search ? [{ name: { contains: search, mode: "insensitive" as const } }] : [])] }, orderBy: { name: "asc" }, take: 5000, select: { name: true, location: true, createdOn: true, monthlyContribution: true, quarterlyIncome: true, investmentType: true, actionPlanProgress: true, managementActions: true, managementRoles: true, coordinatingActors: true, meetingDay: true, meetingTime: true, representatives: true, volunteer: true, regulationFrequency: true, rubricScores: true, observations: true } }) as unknown as Array<Record<string, unknown>>;
    } else if (dataset === "retired-groups") {
      fileName = "psdel-grupos-retirados.csv";
      rows = await this.psdel.retiredGroup.findMany({ where: { AND: [...(search ? [{ OR: [{ name: { contains: search, mode: "insensitive" as const } }, { municipality: { contains: search, mode: "insensitive" as const } }] }] : [])] }, orderBy: { name: "asc" }, take: 5000, select: { kind: true, name: true, municipality: true, community: true, startedAt: true, retiredAt: true, womenCount: true, girlsCount: true, boysCount: true, finalSavings: true, finalLoans: true, reason: true } }) as unknown as Array<Record<string, unknown>>;
    } else if (dataset === "attendance" && query.sessionId) {
      fileName = "psdel-asistencia.csv";
      rows = (await this.records.listAttendance(principal, query.sessionId)).map((row) => ({ Nombre: row.participant.fullName, Genero: row.participant.gender, Lugar: "location" in row.participant ? row.participant.location : undefined, Asistencia: row.status, Observaciones: row.notes }));
    } else if (dataset === "participants") {
      fileName = "psdel-participantes.csv";
      rows = await this.psdel.educationParticipant.findMany({ where: this.records.participantsWhere(principal, query), orderBy: [{ fullName: "asc" }, { id: "asc" }], take: 5000, select: { fullName: true, gender: true, phone: true, location: true, economicActivity: true } });
    } else if (dataset === "sessions") {
      fileName = "psdel-educacion-financiera.csv";
      rows = (await this.records.listSessions(principal, query)).items.map((row) => ({ Grupo: row.title, Proyecto: row.projectName ?? "Educación Financiera", Registro: row.registrationSource === "gag" ? "GAG y PGAG" : "Educación Financiera", Fecha: row.heldAt, Municipio: row.municipality, Comunidad: row.community, Participantes: row._count.attendances, ...(query.groupType === "pgag" ? { "GAG integrantes": row.pgag?._count.memberships ?? 0 } : {}) }));
    } else {
      throw new NotFoundException("No existe ese conjunto de exportación.");
    }
    const content = toCsv(rows);
    await this.access.audit(principal, "export_csv", dataset, principal.id);
    return { fileName, content: `\uFEFF${content}` };
  }

}
