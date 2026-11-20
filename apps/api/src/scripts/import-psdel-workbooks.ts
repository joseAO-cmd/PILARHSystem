import "dotenv/config";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, ClosedGroupKind, GroupStatus, Quarter, UserRole } from "../generated/psdel/client.js";

type Cells = Record<string, string | number | null>;
type SourceRow = { row: number; cells: Cells };
type GagRow = SourceRow & { quarter: Quarter; year: number | null };
type Payload = {
  version: number;
  sourceHashes: Record<string, string>;
  gagReports: GagRow[];
  quarterSummaries?: { year: number; quarter: Quarter; indicators: Cells }[];
  retiredGroups: SourceRow[];
  pgags: SourceRow[];
  pgagMemberships: Array<SourceRow & { pgagName: string }>;
  educationParticipants: SourceRow[];
};

const text = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;
  const normalized = String(value).trim();
  return normalized || null;
};
const num = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(String(value).replace(/,/g, "").replace(/Lps?/gi, "").trim());
  return Number.isFinite(parsed) ? parsed : null;
};
const int = (value: unknown): number | null => {
  const parsed = num(value);
  return parsed === null ? null : Math.trunc(parsed);
};
const date = (value: unknown): Date | null => {
  const raw = text(value);
  if (!raw) return null;
  const parsed = new Date(`${raw.slice(0, 10)}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};
const at = (cells: Cells, index: number) => cells[`column_${index}`];
const key = (value: string) => createHash("sha256").update(value.normalize("NFC").trim().toLocaleLowerCase("es-HN")).digest("hex");
const groupIdentity = (name: string, municipality: string, community: string | null) => `${name}|${municipality}|${community ?? ""}`.normalize("NFC").trim().toLocaleLowerCase("es-HN");

async function main(): Promise<void> {
  if (process.env.PSDEL_SEED_CONFIRM !== "IMPORT_PRIVATE_WORKBOOKS") throw new Error("Para importar, establece PSDEL_SEED_CONFIRM=IMPORT_PRIVATE_WORKBOOKS explícitamente.");
  const databaseUrl = process.env.PSDEL_DATABASE_URL;
  if (!databaseUrl) throw new Error("PSDEL_DATABASE_URL es obligatoria; el importador no usa DATABASE_URL de CADE.");
  const adminEmail = process.env.INITIAL_ADMIN_PSDEL_EMAIL?.trim().toLowerCase();
  if (!adminEmail) throw new Error("INITIAL_ADMIN_PSDEL_EMAIL es obligatoria para registrar el actor de importación.");

  const payloadPath = resolve(process.cwd(), "../../PSDEL/psdel-import.json");
  const payload = JSON.parse(await readFile(payloadPath, "utf8")) as Payload;
  if (payload.version !== 1 || !payload.sourceHashes || Object.keys(payload.sourceHashes).length !== 2) throw new Error("El archivo preparado no tiene el formato PSDEL esperado.");
  const contentHash = key(`psdel-workbook-mapping-v4|${Object.entries(payload.sourceHashes).sort(([a], [b]) => a.localeCompare(b)).map(([name, hash]) => `${name}:${hash}`).join("|")}`);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  try {
    await prisma.$connect();
    const admin = await prisma.user.findUnique({ where: { email: adminEmail }, select: { id: true, role: true, isActive: true } });
    if (!admin || admin.role !== UserRole.administrador || !admin.isActive) throw new Error("No existe un administrador PSDEL activo configurado para registrar la importación.");
    if (!payload.quarterSummaries?.length) throw new Error("Vuelve a preparar los libros para incluir el informe trimestral.");
    await prisma.$transaction(payload.quarterSummaries.map(({ year, quarter, indicators }) => prisma.psdelPeriod.upsert({
      where: { year_quarter: { year, quarter } },
      create: { year, quarter, workbookSummary: indicators },
      update: { workbookSummary: indicators },
    })));
    console.info(`Resúmenes trimestrales actualizados: ${payload.quarterSummaries.length}.`);
    if (process.argv.includes("--quarter-summary-only")) return;

    const priorImport = await prisma.psdelDataImport.findUnique({ where: { contentHash }, select: { id: true, importedAt: true } });
    if (priorImport) {
      console.info("Estos mismos libros ya se importaron; no se aplicaron cambios.");
      return;
    }

    const groupIds = new Map<string, string>();
    const reportRows = new Map<string, GagRow>();
    for (const row of payload.gagReports) {
      if (!row.year || !row.quarter) continue;
      const name = text(at(row.cells, 1));
      const municipality = text(at(row.cells, 2));
      if (!name || !municipality) continue;
      const community = text(at(row.cells, 3));
      const identity = groupIdentity(name, municipality, community);
      reportRows.set(`${identity}|${row.quarter}`, row);
      if (groupIds.has(identity)) continue;
      const sourceKey = key(`gag:${identity}`);
      const groupFields = { name, municipality, community, meetingDay: text(at(row.cells, 4)), meetingTime: text(at(row.cells, 5)), startedAt: date(at(row.cells, 6)), lifeYears: text(at(row.cells, 7)), womenCount: int(at(row.cells, 8)), girlsCount: int(at(row.cells, 9)), boysCount: int(at(row.cells, 10)), weeklySavingsQuota: num(at(row.cells, 11)), representatives: [{ name: text(at(row.cells, 38)), phone: text(at(row.cells, 39)) }, { name: text(at(row.cells, 40)), phone: text(at(row.cells, 41)) }], volunteer: text(at(row.cells, 42)) };
      const group = await prisma.gagGroup.upsert({
        where: { sourceKey },
        create: { sourceKey, ...groupFields, status: GroupStatus.active, createdById: admin.id },
        update: groupFields,
        select: { id: true },
      });
      const sessionFields = { title: name, municipality, community: community?.slice(0, 200), heldAt: groupFields.startedAt, registrationSource: "gag", projectName: "84031 GAG" };
      await prisma.educationSession.upsert({
        where: { gagGroupId: group.id },
        create: { ...sessionFields, gagGroupId: group.id, createdById: admin.id },
        update: sessionFields,
      });
      groupIds.set(identity, group.id);
    }

    const monthlyValues = [[12, 18, 24, 31], [13, 19, 25, 32], [14, 20, 26, 33]];
    for (const [compound, row] of reportRows) {
      const identity = compound.slice(0, compound.lastIndexOf("|"));
      const gagGroupId = groupIds.get(identity);
      if (!gagGroupId || !row.year) continue;
      const rubricScores = Object.fromEntries([
        ["weeklyMeeting", 43], ["womenTakeTurnsFacilitating", 45], ["womenSaveEqually", 46], ["loansRepaidOnTime", 47],
        ["businessesSupportedByLoans", 48], ["booksUpToDate", 49], ["regulationsFollowed", 50],
        ["womenAchievingGoals", 52], ["selfEvaluationCompleted", 53], ["actionPlanExecuted", 54], ["partOfPgag", 55],
      ].flatMap(([field, index]) => {
        const raw = text(at(row.cells, Number(index)));
        if (!raw) return [];
        const parsed = num(raw);
        return [[String(field), parsed ?? raw]];
      }));
      const reportFields = {
        previousSavingsBalance: num(at(row.cells, 16)), savingsQuarterTotal: num(at(row.cells, 15)), savingsCumulative: num(at(row.cells, 17)),
        previousInterestBalance: num(at(row.cells, 22)), interestQuarterTotal: num(at(row.cells, 21)), interestCumulative: num(at(row.cells, 23)),
        previousFinesBalance: num(at(row.cells, 28)), finesQuarterTotal: num(at(row.cells, 27)), finesCumulative: num(at(row.cells, 29)),
        totalCapital: num(at(row.cells, 30)), previousLoansBalance: num(at(row.cells, 35)), loansQuarterTotal: num(at(row.cells, 34)),
        loansCumulative: num(at(row.cells, 36)), groupRatio: num(at(row.cells, 37)), averageAttendance: num(at(row.cells, 44)),
        rubricScores, regulationReviewFrequency: text(at(row.cells, 51)), trainingTopics: text(at(row.cells, 56)),
        trainingProvider: text(at(row.cells, 57)), volunteer: text(at(row.cells, 42)), monthlyVisits: text(at(row.cells, 58)),
        observations: text(at(row.cells, 59)),
      };
      const report = await prisma.gagQuarterReport.upsert({
        where: { gagGroupId_year_quarter: { gagGroupId, year: row.year, quarter: row.quarter } },
        create: { gagGroupId, year: row.year, quarter: row.quarter, ...reportFields, createdById: admin.id },
        update: reportFields,
        select: { id: true },
      });
      await prisma.gagMonthlyReport.deleteMany({ where: { reportId: report.id } });
      await prisma.gagMonthlyReport.createMany({ data: monthlyValues.map(([savings, interest, fines, loans], index) => ({ reportId: report.id, month: index + 1, savings: num(at(row.cells, savings)), interest: num(at(row.cells, interest)), fines: num(at(row.cells, fines)), loans: num(at(row.cells, loans)) })).filter((month) => month.savings !== null || month.interest !== null || month.fines !== null || month.loans !== null) });
    }

    let retiredCount = 0;
    for (const row of payload.retiredGroups) {
      const name = text(at(row.cells, 1));
      const municipality = text(at(row.cells, 2));
      if (!name || !municipality) continue;
      const sourceKey = key(`retired:${groupIdentity(name, municipality, text(at(row.cells, 3)))}`);
      await prisma.retiredGroup.upsert({ where: { sourceKey }, create: { sourceKey, kind: ClosedGroupKind.GAG, name, municipality, community: text(at(row.cells, 3)), startedAt: date(at(row.cells, 4)), retiredAt: date(at(row.cells, 5)), womenCount: int(at(row.cells, 6)), girlsCount: int(at(row.cells, 7)), boysCount: int(at(row.cells, 8)), finalSavings: num(at(row.cells, 9)), finalLoans: num(at(row.cells, 10)), reason: text(at(row.cells, 11)), createdById: admin.id }, update: { name, municipality, community: text(at(row.cells, 3)), startedAt: date(at(row.cells, 4)), retiredAt: date(at(row.cells, 5)), womenCount: int(at(row.cells, 6)), girlsCount: int(at(row.cells, 7)), boysCount: int(at(row.cells, 8)), finalSavings: num(at(row.cells, 9)), finalLoans: num(at(row.cells, 10)), reason: text(at(row.cells, 11)) } });
      retiredCount++;
    }

    const pgagIds = new Map<string, string>();
    for (const row of payload.pgags) {
      const name = text(at(row.cells, 1));
      if (!name) continue;
      const sourceKey = key(`pgag:${name}`);
      const rubricScores = Object.fromEntries([["monthlyMeeting", 18], ["feesPaidOnTime", 19], ["recordsComplete", 20], ["regulationFollowed", 21], ["actionPlanWithSevenRoles", 23], ["financialAudits", 24], ["actionPlansEvaluated", 25]].flatMap(([field, index]) => {
        const raw = text(at(row.cells, Number(index)));
        if (!raw) return [];
        const parsed = num(raw);
        return [[String(field), parsed ?? raw]];
      }));
      const pgagFields = { name, location: text(at(row.cells, 2)), createdOn: date(at(row.cells, 3)), monthlyContribution: num(at(row.cells, 6)), quarterlyIncome: num(at(row.cells, 7)), investmentType: text(at(row.cells, 8)), actionPlanProgress: text(at(row.cells, 9)), managementActions: text(at(row.cells, 10)), managementRoles: text(at(row.cells, 11)), coordinatingActors: text(at(row.cells, 12)), meetingDay: text(at(row.cells, 13)), meetingTime: text(at(row.cells, 14)), representatives: [at(row.cells, 15), at(row.cells, 16)].map(text), volunteer: text(at(row.cells, 17)), regulationFrequency: text(at(row.cells, 22)), observations: text(at(row.cells, 26)), rubricScores };
      const pgag = await prisma.pgag.upsert({ where: { sourceKey }, create: { sourceKey, ...pgagFields, createdById: admin.id }, update: pgagFields, select: { id: true } });
      const sessionFields = { title: name, heldAt: pgagFields.createdOn, registrationSource: "gag", projectName: "84031 GAG" };
      await prisma.educationSession.upsert({
        where: { pgagId: pgag.id },
        create: { ...sessionFields, pgagId: pgag.id, createdById: admin.id },
        update: sessionFields,
      });
      pgagIds.set(name.normalize("NFC").trim().toLocaleLowerCase("es-HN"), pgag.id);
    }
    for (const row of payload.pgagMemberships) {
      const pgagId = pgagIds.get(row.pgagName.normalize("NFC").trim().toLocaleLowerCase("es-HN"));
      const sourceGagName = text(at(row.cells, 4));
      if (!pgagId || !sourceGagName) continue;
      await prisma.pgagMembership.upsert({ where: { pgagId_sourceGagName: { pgagId, sourceGagName } }, create: { pgagId, sourceGagName, womenCount: int(at(row.cells, 5)), monthlyFee: num(at(row.cells, 6)), roleNotes: text(at(row.cells, 11)), representative: text(at(row.cells, 15)), phone: text(at(row.cells, 16)) }, update: { womenCount: int(at(row.cells, 5)), monthlyFee: num(at(row.cells, 6)), roleNotes: text(at(row.cells, 11)), representative: text(at(row.cells, 15)), phone: text(at(row.cells, 16)) } });
    }

    let participantCount = 0;
    const workbookSessionId = "7d497986-bfe1-4dd2-9ad8-177341dad5d9";
    for (const row of payload.educationParticipants) {
      const fullName = text(at(row.cells, 2));
      if (!fullName) continue;
      const sourceKey = key(`education:${fullName}|${text(at(row.cells, 4)) ?? ""}|${row.row}`);
      const participant = await prisma.educationParticipant.upsert({ where: { sourceKey }, create: { sourceKey, fullName, gender: text(at(row.cells, 3)), phone: text(at(row.cells, 4)), location: text(at(row.cells, 5)), economicActivity: text(at(row.cells, 6)), sourceRow: row.row, createdById: admin.id }, update: { fullName, gender: text(at(row.cells, 3)), phone: text(at(row.cells, 4)), location: text(at(row.cells, 5)), economicActivity: text(at(row.cells, 6)), sourceRow: row.row } });
      await prisma.educationSession.upsert({
        where: { id: workbookSessionId },
        create: { id: workbookSessionId, title: "Participación Total Jornadas", registrationSource: "education", projectName: "Educación Financiera", createdById: admin.id },
        update: {},
      });
      await prisma.educationAttendance.upsert({
        where: { sessionId_participantId: { sessionId: workbookSessionId, participantId: participant.id } },
        create: { sessionId: workbookSessionId, participantId: participant.id, createdById: admin.id },
        update: {},
      });
      participantCount++;
    }

    const rowCounts = { gagGroups: groupIds.size, gagQuarterReports: reportRows.size, retiredGroups: retiredCount, pgags: pgagIds.size, pgagMemberships: payload.pgagMemberships.length, educationParticipants: participantCount };
    await prisma.psdelDataImport.create({ data: { sourceName: "Libros locales GAG, PGAG y jornadas PSDEL", contentHash, importedById: admin.id, rowCounts } });
    console.info(`Importación PSDEL completada. Conteos: ${JSON.stringify(rowCounts)}. El contenido de los libros no se registró en consola.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const errorType = error instanceof Error ? error.constructor.name : "Error";
  const errorCode = error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : "sin código";
  console.error(`Falló la importación PSDEL (${errorType}, ${errorCode}). Se omitieron detalles para evitar exponer contenido de los libros o credenciales.`);
  process.exitCode = 1;
});
