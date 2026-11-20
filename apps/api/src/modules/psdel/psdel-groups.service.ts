import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "../../generated/psdel/client.js";
import { PsdelPrismaService } from "../../infrastructure/database/psdel-prisma.service.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import type { CreateGagDto, CreatePgagDto, CreatePgagMembershipDto, CreateQuarterReportDto, CreateRetiredGroupDto, ListPsdelQueryDto } from "./psdel.dto.js";
import { PsdelRecordAccessService } from "./psdel-record-access.service.js";

@Injectable()
export class PsdelGroupsService {
  constructor(private readonly psdel: PsdelPrismaService, private readonly access: PsdelRecordAccessService) {}

  async listGags(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto) {
    this.access.assertModule(principal, "gag");
    const search = query.search.trim();
    const where = search ? { OR: [{ name: { contains: search, mode: "insensitive" as const } }, { municipality: { contains: search, mode: "insensitive" as const } }] } : {};
    const groups = await this.psdel.gagGroup.findMany({ where, orderBy: [{ municipality: "asc" }, { name: "asc" }], take: 200, include: { _count: { select: { reports: true } } } });
    return { items: groups, pageSize: 200 };
  }

  async createGag(principal: AuthenticatedPrincipal, input: CreateGagDto) {
    this.access.assertModule(principal, "gag");
    const assignedUserId = await this.access.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, representatives, ...fields } = input;
    return this.psdel.$transaction(async (tx) => {
      const item = await tx.gagGroup.create({ data: { ...fields, representatives: representatives as Prisma.InputJsonValue | undefined, startedAt: input.startedAt ? new Date(input.startedAt) : undefined, createdById: principal.id, assignedUserId } });
      await tx.educationSession.create({ data: {
        title: item.name, heldAt: item.startedAt, municipality: item.municipality, community: item.community?.slice(0, 200),
        registrationSource: "gag", projectName: "84031 GAG", gagGroupId: item.id, createdById: principal.id, assignedUserId,
      } });
      await this.access.audit(principal, "create", "gag_group", item.id, tx);
      return item;
    });
  }

  async updateGag(principal: AuthenticatedPrincipal, id: string, input: CreateGagDto) {
    this.access.assertModule(principal, "gag");
    await this.findGag(principal, id);
    const assignedUserId = await this.access.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, representatives, startedAt, ...fields } = input;
    return this.psdel.$transaction(async (tx) => {
      const item = await tx.gagGroup.update({ where: { id }, data: { ...fields, representatives: representatives as Prisma.InputJsonValue | undefined, startedAt: startedAt ? new Date(startedAt) : null, assignedUserId } });
      await tx.educationSession.updateMany({ where: { gagGroupId: id }, data: { title: item.name, heldAt: item.startedAt, assignedUserId, municipality: item.municipality, community: item.community?.slice(0, 200) } });
      await this.access.audit(principal, "update", "gag_group", item.id, tx);
      return item;
    });
  }

  async createPgag(principal: AuthenticatedPrincipal, input: CreatePgagDto) {
    this.access.assertModule(principal, "gag");
    const assignedUserId = await this.access.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, createdOn, representatives, ...fields } = input;
    return this.psdel.$transaction(async (tx) => {
      const item = await tx.pgag.create({ data: { ...fields, representatives: representatives as Prisma.InputJsonValue | undefined, createdOn: createdOn ? new Date(createdOn) : undefined, createdById: principal.id, assignedUserId } });
      await tx.educationSession.create({ data: {
        title: item.name, heldAt: item.createdOn, registrationSource: "gag", projectName: "84031 GAG",
        pgagId: item.id, createdById: principal.id, assignedUserId,
      } });
      await this.access.audit(principal, "create", "pgag", item.id, tx);
      return item;
    });
  }

  async updatePgag(principal: AuthenticatedPrincipal, id: string, input: CreatePgagDto) {
    this.access.assertModule(principal, "gag");
    const existing = await this.psdel.pgag.findFirst({ where: { id, ...this.access.scope(principal) }, select: { id: true } });
    if (!existing) throw new NotFoundException("No se encontró la PGAG dentro de tus registros autorizados.");
    const assignedUserId = await this.access.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, createdOn, representatives, ...fields } = input;
    return this.psdel.$transaction(async (tx) => {
      const item = await tx.pgag.update({ where: { id }, data: { ...fields, representatives: representatives as Prisma.InputJsonValue | undefined, createdOn: createdOn ? new Date(createdOn) : null, assignedUserId } });
      await tx.educationSession.updateMany({ where: { pgagId: id }, data: { title: item.name, heldAt: item.createdOn, assignedUserId } });
      await this.access.audit(principal, "update", "pgag", item.id, tx);
      return item;
    });
  }

  async addPgagMembership(principal: AuthenticatedPrincipal, pgagId: string, input: CreatePgagMembershipDto) {
    this.access.assertModule(principal, "gag");
    const pgag = await this.psdel.pgag.findFirst({ where: { id: pgagId, ...this.access.scope(principal) }, select: { id: true } });
    if (!pgag) throw new NotFoundException("No se encontró la PGAG dentro de tus registros autorizados.");
    const gagGroup = await this.psdel.gagGroup.findFirst({ where: { name: { equals: input.sourceGagName, mode: "insensitive" }, ...this.access.scope(principal) }, select: { id: true } });
    const item = await this.psdel.pgagMembership.upsert({
      where: { pgagId_sourceGagName: { pgagId, sourceGagName: input.sourceGagName } },
      create: { pgagId, sourceGagName: input.sourceGagName, gagGroupId: gagGroup?.id, womenCount: input.womenCount, monthlyFee: input.monthlyFee, roleNotes: input.roleNotes, representative: input.representative, phone: input.phone },
      update: { gagGroupId: gagGroup?.id, womenCount: input.womenCount, monthlyFee: input.monthlyFee, roleNotes: input.roleNotes, representative: input.representative, phone: input.phone },
    });
    await this.access.audit(principal, "upsert", "pgag_membership", item.id);
    return item;
  }

  async createRetired(principal: AuthenticatedPrincipal, input: CreateRetiredGroupDto) {
    this.access.assertModule(principal, "gag");
    const assignedUserId = await this.access.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, startedAt, retiredAt, ...fields } = input;
    const item = await this.psdel.retiredGroup.create({ data: { ...fields, startedAt: startedAt ? new Date(startedAt) : undefined, retiredAt: retiredAt ? new Date(retiredAt) : undefined, createdById: principal.id, assignedUserId } });
    await this.access.audit(principal, "create", "retired_group", item.id);
    return item;
  }

  async updateRetired(principal: AuthenticatedPrincipal, id: string, input: CreateRetiredGroupDto) {
    this.access.assertModule(principal, "gag");
    const existing = await this.psdel.retiredGroup.findFirst({ where: { id, ...this.access.scope(principal) }, select: { id: true } });
    if (!existing) throw new NotFoundException("No se encontró el registro dentro de tus registros autorizados.");
    const assignedUserId = await this.access.assertAssignable(principal, input.assignedUserId);
    const { assignedUserId: _ignored, startedAt, retiredAt, ...fields } = input;
    const item = await this.psdel.retiredGroup.update({ where: { id }, data: { ...fields, startedAt: startedAt ? new Date(startedAt) : null, retiredAt: retiredAt ? new Date(retiredAt) : null, assignedUserId } });
    await this.access.audit(principal, "update", "retired_group", item.id);
    return item;
  }

  async listGagReports(principal: AuthenticatedPrincipal, gagGroupId: string, query: ListPsdelQueryDto) {
    this.access.assertModule(principal, "gag");
    await this.findGag(principal, gagGroupId, false);
    return this.psdel.gagQuarterReport.findMany({ where: { gagGroupId, ...(query.year ? { year: query.year } : {}), ...(query.quarter ? { quarter: query.quarter } : {}) }, orderBy: [{ year: "desc" }, { quarter: "desc" }], include: { months: { orderBy: { month: "asc" } } } });
  }

  async createGagReport(principal: AuthenticatedPrincipal, gagGroupId: string, input: CreateQuarterReportDto) {
    this.access.assertModule(principal, "gag");
    await this.findGag(principal, gagGroupId);
    return this.psdel.$transaction((tx) => this.saveQuarterReport(tx, principal, gagGroupId, input));
  }

  async saveQuarterReport(tx: Prisma.TransactionClient, principal: AuthenticatedPrincipal, gagGroupId: string, input: CreateQuarterReportDto) {
    const { months, ...report } = input;
    if (months && new Set(months.map((month) => month.month)).size !== months.length) {
      throw new ConflictException("Cada mes del trimestre se registra una sola vez.");
    }
    if (months?.length) {
      if (report.quarter === "Q4") {
        const previous = await tx.gagQuarterReport.findUnique({ where: { gagGroupId_year_quarter: { gagGroupId, year: report.year, quarter: "Q3" } } });
        if (previous) {
          report.previousSavingsBalance ??= previous.savingsCumulative === null ? undefined : Number(previous.savingsCumulative);
          report.previousInterestBalance ??= previous.interestCumulative === null ? undefined : Number(previous.interestCumulative);
          report.previousFinesBalance ??= previous.finesCumulative === null ? undefined : Number(previous.finesCumulative);
          report.previousLoansBalance ??= previous.loansCumulative === null ? undefined : Number(previous.loansCumulative);
        }
      }
      const sum = (key: "savings" | "interest" | "fines" | "loans") => Math.round(months.reduce((total, month) => total + Number(month[key] ?? 0), 0) * 100) / 100;
      const total = (current: number, previous?: number) => Math.round((current + (previous ?? 0)) * 100) / 100;
      report.savingsQuarterTotal = sum("savings");
      report.interestQuarterTotal = sum("interest");
      report.finesQuarterTotal = sum("fines");
      report.loansQuarterTotal = sum("loans");
      report.savingsCumulative = total(report.savingsQuarterTotal, report.previousSavingsBalance);
      report.interestCumulative = total(report.interestQuarterTotal, report.previousInterestBalance);
      report.finesCumulative = total(report.finesQuarterTotal, report.previousFinesBalance);
      report.loansCumulative = total(report.loansQuarterTotal, report.previousLoansBalance);
      report.totalCapital = report.quarter === "Q2"
        ? total(report.savingsCumulative + report.interestQuarterTotal, report.finesQuarterTotal)
        : total(report.savingsCumulative + report.interestCumulative, report.finesCumulative);
      report.groupRatio = report.savingsCumulative ? report.loansCumulative / report.savingsCumulative : undefined;
    }
    const values = { ...report, ...(months?.length && !report.savingsCumulative ? { groupRatio: null } : {}) };
    const item = await tx.gagQuarterReport.upsert({
      where: { gagGroupId_year_quarter: { gagGroupId, year: report.year, quarter: report.quarter } },
      create: { ...values, gagGroupId, createdById: principal.id, months: { create: months ?? [] } },
      update: { ...values, months: months ? { deleteMany: {}, create: months } : undefined },
      include: { months: { orderBy: { month: "asc" } } },
    });
    await this.access.audit(principal, "upsert", "gag_quarter_report", item.id, tx);
    return item;
  }

  async listPgags(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto) {
    this.access.assertModule(principal, "gag");
    const search = query.search.trim();
    const items = await this.psdel.pgag.findMany({
      where: search ? { name: { contains: search, mode: "insensitive" } } : {},
      orderBy: { name: "asc" }, take: 200, include: { memberships: true },
    });
    return { items: items, pageSize: 200 };
  }

  async listRetired(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto) {
    this.access.assertModule(principal, "gag");
    const search = query.search.trim();
    const items = await this.psdel.retiredGroup.findMany({
      where: search ? { OR: [{ name: { contains: search, mode: "insensitive" as const } }, { municipality: { contains: search, mode: "insensitive" as const } }] } : {},
      orderBy: [{ retiredAt: "desc" }, { name: "asc" }], take: 200,
    });
    return { items, pageSize: 200 };
  }

  private async findGag(principal: AuthenticatedPrincipal, id: string, write = true) {
    const item = await this.psdel.gagGroup.findFirst({ where: { id, ...(write ? this.access.scope(principal) : {}) } });
    if (!item) throw new NotFoundException("No se encontró el grupo dentro de tus registros autorizados.");
    return item;
  }
}
