import { cents, decimalAmount } from "./monitoring-money.js";
import { areas, type Area, type Kind } from "./monitoring-definition.js";
import type { RecordView } from "./monitoring.service.js";

type AnalysisQuery = { area?: string; project?: string; from?: string; to?: string };
type Point = { label: string; total: number };
const percent = (part: bigint, total: bigint) => total === 0n ? 0 : Number(part) * 100 / Number(total);
const kindsFor = {
  gag: { projects: "gag-project", activities: "gag-activity", people: "gag-person" },
  education: { activities: "education-activity", people: "education-person" },
  rse: { projects: "rse-project", activities: "rse-activity" },
} as const;

function counts(values: (string | number | undefined)[]): Point[] {
  const totals = new Map<string, number>();
  for (const value of values) if (value) totals.set(String(value), (totals.get(String(value)) ?? 0) + 1);
  return Array.from(totals, ([label, total]) => ({ label, total })).sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "es-HN"));
}

function projectPeriod(record: RecordView) {
  const month = (Number(String(record.data.quarter).slice(1)) - 1) * 3 + 1;
  const year = Number(record.data.year);
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const end = new Date(Date.UTC(year, month + 2, 0)).toISOString().slice(0, 10);
  return [String(record.data.startDate || start), String(record.data.endDate || end)];
}

function uniquePeople(people: RecordView[]) {
  const seen = new Set<string>();
  return people.filter((person) => {
    const key = String(person.data.dni ?? "").replace(/[\s-]/g, "").toUpperCase() || person.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function buildMonitoringAnalysis(rows: RecordView[], scope: Area[], query: AnalysisQuery, showFinance: boolean) {
  const byKind = (kind?: Kind) => kind ? rows.filter((row) => row.kind === kind) : [];
  const labels = new Map(byKind("catalog").map((row) => [`${row.data.category}:${row.data.code}`, row.name]));
  const label = (key: string, code: unknown) => labels.get(`${key}:${code}`) ?? "Sin especificar";
  const inPeriod = (start: string, end = start) => (!query.from || (end && end >= query.from)) && (!query.to || (start && start <= query.to));
  const allProjects = rows.filter((row) => row.kind === "gag-project" || row.kind === "rse-project");
  const investments = byKind("rse-investment");
  const rseProjects = byKind("rse-project");
  const rseActivities = byKind("rse-activity");
  const money = (investment: RecordView) => {
    const total = cents(investment.amount);
    const projects = rseProjects.filter((project) => project.parentId === investment.id).map((project) => {
      const activities = rseActivities.filter((row) => row.parentId === project.id);
      const assigned = cents(project.amount);
      const executed = activities.reduce((sum, row) => sum + cents(row.amount), 0n);
      return { project, activities, assigned, executed };
    });
    const spent = projects.reduce((sum, item) => sum + item.assigned, 0n);
    const executed = projects.reduce((sum, item) => sum + item.executed, 0n);
    const balance = total - spent;
    return {
      id: investment.id, name: investment.name, provider: rows.find((row) => row.id === investment.parentId)?.name ?? "",
      date: String(investment.data.date), purpose: String(investment.data.purpose), notes: String(investment.data.notes ?? ""),
      total: decimalAmount(total), spent: decimalAmount(spent), executed: decimalAmount(executed), balance: decimalAmount(balance),
      remaining: percent(balance, total),
      projects: projects.map(({ project, activities, assigned, executed }) => ({
        id: project.id, name: project.name, assigned: decimalAmount(assigned), executed: decimalAmount(executed),
        remaining: percent(assigned - executed, assigned),
        activities: activities.map((row) => ({ id: row.id, name: row.name, date: String(row.data.date), amount: row.amount ?? "0.00" })),
      })),
    };
  };

  const sections = scope.map((area) => {
    const config = kindsFor[area];
    const projects = byKind("projects" in config ? config.projects : undefined).filter((row) => {
      if (query.project && query.project !== row.id) return false;
      if (area === "gag") {
        const [start, end] = projectPeriod(row);
        return inPeriod(start, end);
      }
      return inPeriod(String(row.data.startDate), String(row.data.endDate));
    });
    const projectIndex = new Map(projects.map((row) => [row.id, row]));
    const activities = byKind("activities" in config ? config.activities : undefined).filter((row) => {
      if (area === "gag") return Boolean(row.parentId && projectIndex.has(row.parentId));
      if (area === "rse") return Boolean(row.parentId && projectIndex.has(row.parentId)) && inPeriod(String(row.data.date));
      return !query.project && inPeriod(String(row.data.date));
    });
    const activityIndex = new Map(activities.map((row) => [row.id, row]));
    const participants = byKind("people" in config ? config.people : undefined).filter((row) =>
      row.parentId ? activityIndex.has(row.parentId) : !query.project && !query.from && !query.to);
    const beneficiaries = area === "rse" ? [...projects, ...byKind("rse-beneficiary").filter((row) => row.parentId && projectIndex.has(row.parentId))] : [];
    const people: RecordView[] = area === "rse" ? beneficiaries.map((row) => ({ ...row,
      data: { ...row.data, department: row.data.department ?? (row.parentId ? projectIndex.get(row.parentId)?.data.department : "") ?? "" },
    })) : participants;
    const unique = uniquePeople(people);
    const ages = unique.flatMap((person) => typeof person.data.age === "number" ? [person.data.age] : []);
    const demographics = {
      men: unique.filter((person) => person.data.sex === "male").length,
      women: unique.filter((person) => person.data.sex === "female").length,
      averageAge: ages.length ? ages.reduce((sum, age) => sum + age, 0) / ages.length : null,
    };
    const attendance = new Map<string, number>();
    for (const participant of participants) {
      if (participant.parentId) attendance.set(participant.parentId, (attendance.get(participant.parentId) ?? 0) + 1);
    }
    const entities = area === "rse" ? projects : activities;
    const relatedInvestments = new Set(projects.map((row) => row.parentId));
    const filteredFinance = area === "rse"
      ? investments.filter((row) => query.project ? relatedInvestments.has(row.id) : inPeriod(String(row.data.date))).map(money)
      : [];
    const finance = showFinance ? filteredFinance : [];
    const financeSummary = area === "rse" ? {
      total: decimalAmount(filteredFinance.reduce((sum, item) => sum + cents(item.total), 0n)),
      spent: decimalAmount(filteredFinance.reduce((sum, item) => sum + cents(item.spent), 0n)),
      executed: decimalAmount(filteredFinance.reduce((sum, item) => sum + cents(item.executed), 0n)),
      balance: decimalAmount(filteredFinance.reduce((sum, item) => sum + cents(item.balance), 0n)),
    } : null;

    const indicators = byKind("indicator").filter((row) => row.data.area === area).map((row) => {
      const { measurement, segment, goal, date, description } = row.data;
      const matchingPeople = people.filter((person) => !segment || segment === "all" || person.data.sex === segment);
      let current = 0;
      if (measurement === "people") current = uniquePeople(matchingPeople).length;
      if (measurement === "attendance") current = participants.filter((person) => person.parentId).length;
      if (measurement === "activities") current = activities.length;
      if (measurement === "projects") current = projects.length;
      return { id: row.id, name: row.name, measurement: label("measurement", measurement), date: String(date ?? ""),
        goal: Number(goal), current, description: String(description ?? "") };
    });
    const reportingRows = [
      ...projects.map((row) => ({ type: area === "gag" ? "Proyecto trimestral" : "Proyecto", name: row.name, date: String(row.data.startDate ?? row.data.year ?? ""),
        department: String(row.data.department), project: row.name, total: 1 })),
      ...activities.map((row) => ({ type: "Actividad", name: row.name,
        date: String(row.data.date ?? (row.parentId ? projectIndex.get(row.parentId)?.data.startDate : "") ?? ""),
        department: String(row.data.department), project: row.parentId ? projectIndex.get(row.parentId)?.name ?? "" : "",
        total: area === "gag" ? Number(row.data.women) : attendance.get(row.id) ?? 0 })),
      ...counts(people.map((row) => row.data.department || "Sin especificar")).map(({ label: department, total }) =>
        ({ type: "Personas", name: "Registros por departamento", date: "", department, project: "", total })),
    ];
    return {
      area, label: areas[area], indicators, finance, financeSummary, reportingRows, demographics,
      totals: { projects: projects.length, activities: activities.length, people: unique.length, attendance: participants.filter((row) => row.parentId).length },
      department: counts(entities.map((row) => row.data.department)),
      breakdown: area === "gag" ? counts(activities.map((row) => label("group", row.data.group)))
        : area === "education" ? counts(people.map((row) => label("sex", row.data.sex)))
          : counts(projects.map((row) => label("benefit", row.data.benefit))),
      monthly: counts(entities.map((row) => {
        if (area === "gag" && row.parentId) {
          const project = projectIndex.get(row.parentId);
          return project ? `${project.data.year} · ${label("quarter", project.data.quarter)}` : "";
        }
        return String(row.data.date ?? row.data.startDate ?? "").slice(0, 7);
      })).sort((a, b) => a.label.localeCompare(b.label)),
      participation: area === "gag" ? [["Mujeres", "women"], ["Niñas", "girls"], ["Niños", "boys"]].map(([label, key]) =>
        ({ label, total: activities.reduce((total, row) => total + Number(row.data[key] ?? 0), 0) })) : [],
    };
  });

  return { sections, projects: allProjects.map(({ id, name, kind }) => ({ id, name, area: kind === "gag-project" ? "gag" : "rse" })),
    areas: scope.map((area) => ({ value: area, label: areas[area] })) };
}
