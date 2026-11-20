import { Injectable } from "@nestjs/common";
import type { ListPsdelQueryDto } from "./psdel.dto.js";
import { PsdelPrismaService } from "../../infrastructure/database/psdel-prisma.service.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import { PsdelService } from "./psdel.service.js";

@Injectable()
export class PsdelAnalysisService {
  constructor(private readonly psdel: PsdelPrismaService, private readonly records: PsdelService) {}

  async quarterSummary(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto) {
    this.records.assertAnalysis(principal);
    const periods = (await this.records.registrationOptions(principal)).periods;
    const year = query.year ?? Math.max(...periods.map((period) => period.year), 2000);
    const [reports, pgags, memberships, retired, pgagReports, workbookPeriods] = await Promise.all([
      this.psdel.gagQuarterReport.findMany({
        where: { year }, include: { gagGroup: { select: { womenCount: true, girlsCount: true, boysCount: true, weeklySavingsQuota: true } } },
      }),
      this.psdel.pgag.findMany({ select: { createdOn: true } }),
      this.psdel.pgagMembership.count(),
      this.psdel.retiredGroup.findMany({ where: { kind: "GAG", retiredAt: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } }, select: { retiredAt: true } }),
      this.psdel.psdelPgagQuarter.findMany({ where: { year: { lte: year } } }),
      this.psdel.psdelPeriod.findMany({ where: { year }, select: { quarter: true, workbookSummary: true } }),
    ]);
    const items = [1, 2, 3, 4].map((number) => {
      const quarter = `Q${number}`;
      const rows = reports.filter((row) => row.quarter === quarter);
      const start = new Date(Date.UTC(year, (number - 1) * 3, 1));
      const end = new Date(Date.UTC(year, number * 3, 1));
      const sum = (read: (row: (typeof rows)[number]) => unknown) => rows.reduce((total, row) => total + Number(read(row) ?? 0), 0);
      const savings = sum((row) => row.savingsCumulative);
      const loans = sum((row) => row.loansCumulative);
      const quotas = rows.filter((row) => row.gagGroup.weeklySavingsQuota !== null);
      const pgagRows = pgagReports.filter((row) => row.year === year && row.quarter === quarter);
      const cumulativePgagRows = pgagReports.filter((row) => row.year < year || row.quarter <= quarter);
      const pgagTotal = (rows: typeof pgagReports, key: "income" | "expenses") => rows.reduce((total, row) => total + Number(row[key]), 0);
      const workbookSummary = workbookPeriods.find((period) => period.quarter === quarter)?.workbookSummary;
      const workbookValues = workbookSummary && typeof workbookSummary === "object" && !Array.isArray(workbookSummary) ? workbookSummary : {};
      return {
        newGags: null, totalGags: null, linkedGags: null,
        gagBusinesses: null, gagPositives: null, gagChallenges: null,

        pgagIncome: pgagRows.length ? pgagTotal(pgagRows, "income") : null,
        pgagCumulative: cumulativePgagRows.length ? pgagTotal(cumulativePgagRows, "income") : null,
        pgagCapital: cumulativePgagRows.length ? pgagTotal(cumulativePgagRows, "income") - pgagTotal(cumulativePgagRows, "expenses") : null,
        investments: pgagRows.map((row) => row.investments).filter(Boolean).join(" · "),
        challenges: pgagRows.map((row) => row.challenges).filter(Boolean).join(" · "),
        positives: pgagRows.map((row) => row.positives).filter(Boolean).join(" · "),
        gagCount: rows.length, retired: retired.filter((row) => row.retiredAt && row.retiredAt >= start && row.retiredAt < end).length,
        women: sum((row) => row.gagGroup.womenCount), girls: sum((row) => row.gagGroup.girlsCount), boys: sum((row) => row.gagGroup.boysCount),
        weeklyQuota: quotas.length ? sum((row) => row.gagGroup.weeklySavingsQuota) / quotas.length : null,
        savingsQuarter: sum((row) => row.savingsQuarterTotal), savings,
        loansQuarter: sum((row) => row.loansQuarterTotal), loans, ratio: savings ? loans / savings : null, capital: sum((row) => row.totalCapital),
        newPgags: pgags.filter((row) => row.createdOn && row.createdOn >= start && row.createdOn < end).length,
        pgags: pgags.filter((row) => row.createdOn && row.createdOn < end).length,
        ...workbookValues,
        quarter,
      };
    });
    return { year, years: [...new Set(periods.map((row) => row.year))].sort((a, b) => b - a), items, memberships };
  }

  async summary(principal: AuthenticatedPrincipal, query: ListPsdelQueryDto) {
    const where = this.records.analysisSessionWhere(principal, query);
    const hasFilters = Boolean(query.source || query.from || query.until || query.search || query.project);
    const [gags, pgags, retiredGroups, participants, sessions, quarterReports, attendances, bySource] = await Promise.all([
      this.psdel.gagGroup.count(), this.psdel.pgag.count(), this.psdel.retiredGroup.count(),
      this.psdel.educationParticipant.count({ where: { archivedAt: null, ...(hasFilters ? { attendances: { some: { session: where } } } : {}) } }),
      this.psdel.educationSession.count({ where }), this.psdel.gagQuarterReport.count(),
      this.psdel.educationAttendance.count({ where: { session: where, participant: { archivedAt: null }, status: "attended" } }),
      this.psdel.educationSession.groupBy({ by: ["registrationSource"], where, _count: { _all: true } }),
    ]);
    return { gags, pgags, retiredGroups, participants, sessions, quarterReports, attendances, bySource: bySource.map((row) => ({ source: row.registrationSource, total: row._count._all })), generatedAt: new Date().toISOString() };
  }

}
