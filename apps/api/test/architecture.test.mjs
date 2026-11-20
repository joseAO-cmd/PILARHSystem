import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { NestFactory } from "@nestjs/core";
import nodemailer from "nodemailer";
import { AppModule } from "../dist/test-architecture/app.module.js";
import { AuthService } from "../dist/test-architecture/modules/auth/auth.service.js";
import { RecordAccessPolicy } from "../dist/test-architecture/modules/auth/record-access.policy.js";
import { permitsCsrfRequest, routeAccess } from "../dist/test-architecture/modules/auth/route-access.policy.js";
import { newSessionToken, newToken, SessionService, tokenDigest } from "../dist/test-architecture/modules/auth/session.service.js";
import { PasswordResetMailerService } from "../dist/test-architecture/infrastructure/mail/password-reset-mailer.service.js";
import { ageDateRange } from "../dist/test-architecture/modules/registry/common/age-date-range.js";
import { PsdelGroupsService } from "../dist/test-architecture/modules/psdel/psdel-groups.service.js";
import { PsdelRecordAccessService } from "../dist/test-architecture/modules/psdel/psdel-record-access.service.js";
import { PsdelService } from "../dist/test-architecture/modules/psdel/psdel.service.js";

const general = { id: "general", email: "general@example.test", role: "administrador_general", area: "CADE", psdelModule: null,
  passwordHash: "hash:current", credentialVersion: 1, mustChangePassword: false, isActive: true, resetVersion: 0 };
const psdel = { ...general, id: "psdel", email: "psdel@example.test", role: "administrador", area: "PSDEL" };

process.env.DATABASE_URL = "postgresql://localhost/test";
process.env.PSDEL_DATABASE_URL = "postgresql://localhost/psdel_test";
process.env.WEB_ORIGIN = "https://app.example.test";
process.env.INITIAL_GENERAL_ADMIN = general.email;
for (const area of ["CADE", "PSDEL", "GENERAL"]) {
  delete process.env[`SMTP_USER_${area}`];
  delete process.env[`SMTP_PASSWORD_${area}`];
}

const hasher = {
  hash: async password => `hash:${password}`,
  verify: async (hash, password) => hash === `hash:${password}`,
};
const settings = { generalAdminEmail: general.email, sessionIdleMs: 3_600_000, sessionLifetimeMs: 43_200_000 };
const recordedSessions = [];
const store = {
  areas: () => ["CADE", "PSDEL"],
  findByEmail: async (area, email) => [general, psdel].find(account => account.email === email && account.area === area),
  findUser: async (area, id) => [general, psdel].find(account => account.id === id && account.area === area),
  createSession: async (user, id) => { recordedSessions.push({ user, id }); },
  updateProfile: async (user, displayName) => ({ ...user, displayName }),
  changePassword: async (user, hash, version) => ({ ...user, passwordHash: hash, credentialVersion: version + 1 }),
};

test("Nest wires the full module graph without opening a database connection", async () => {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
  try {
    assert.ok(app.get(AuthService));
    assert.ok(app.get(SessionService));
  } finally {
    await app.close();
  }
});

test("authentication and HTTP guards depend on ports instead of a database client", async () => {
  for (const module of ["auth.service", "session.service", "auth-session.guard", "csrf.guard", "route-access.policy"]) {
    const source = await readFile(new URL(`../src/modules/auth/${module}.ts`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /from ["'][^"']*(?:generated|infrastructure\/database|@prisma)/, module);
  }
});

test("general administrator signs in from both choices and can update the own profile and password", async () => {
  const auth = new AuthService(store, hasher, {}, settings);
  await auth.onModuleInit();
  for (const area of ["CADE", "PSDEL"]) {
    const session = await auth.login(area, general.email.toUpperCase(), "current");
    assert.equal(session.user.role, "administrador_general");
    assert.match(session.token, /^c\./);
    assert.equal(recordedSessions.at(-1).id, tokenDigest(session.token));
  }
  const profile = await auth.updateProfile(general, "Nombre visible");
  assert.equal(profile.displayName, "Nombre visible");
  assert.equal(profile.email, general.email);
  assert.equal(Object.hasOwn(profile, "passwordHash"), false);
  await assert.rejects(auth.updateProfile(psdel, "Nombre visible"), { status: 403 });
  await assert.rejects(auth.changePassword(general, "incorrecta", "new", false), { status: 401 });
  const updated = await auth.changePassword(general, "current", "new", false);
  assert.equal(updated.user.role, general.role);
  assert.match(updated.token, /^c\./);
});

test("recovery from either choice sends to the configured general SMTP mailbox", async context => {
  const messages = [];
  context.mock.method(nodemailer, "createTransport", () => ({
    sendMail: async message => { messages.push(message); },
  }));
  const smtpKeys = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER_GENERAL", "SMTP_PASSWORD_GENERAL"];
  const previous = Object.fromEntries(smtpKeys.map(key => [key, process.env[key]]));
  try {
    Object.assign(process.env, {
      SMTP_HOST: "smtp.example.test",
      SMTP_PORT: "465",
      SMTP_USER_GENERAL: "general-recovery@pilarh.org",
      SMTP_PASSWORD_GENERAL: "test-smtp-password",
    });
    const recovery = [];
    const auth = new AuthService({
      ...store,
      requestReset: async (user, digest) => { recovery.push({ user, digest }); return 1; },
    }, hasher, new PasswordResetMailerService(), settings);
    for (const area of ["CADE", "PSDEL"]) await auth.requestPasswordReset(area, general.email);
    await auth.requestPasswordReset("PSDEL", "absent@example.test");
    assert.equal(messages.length, 2);
    for (const [index, message] of messages.entries()) {
      assert.equal(message.to, process.env.SMTP_USER_GENERAL);
      assert.equal(message.from.address, process.env.SMTP_USER_GENERAL);
      const resetUrl = new URL(message.text.match(/https:\/\/[^\s]+/)[0]);
      assert.equal(resetUrl.pathname, "/recuperar-contrasena");
      assert.equal(tokenDigest(resetUrl.searchParams.get("token")), recovery[index].digest);
      assert.equal(recovery[index].user.area, "CADE");
    }
  } finally {
    for (const key of smtpKeys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("general administrator can consume the active reset generation once", async () => {
  const token = newToken();
  const reset = {
    id: "reset", userId: general.id, tokenHash: tokenDigest(token), generation: general.resetVersion,
    expiresAt: new Date(Date.now() + 60_000), usedAt: null, user: general,
  };
  const auth = new AuthService({
    ...store,
    findReset: async (area, hash) => area === "CADE" && hash === reset.tokenHash ? reset : null,
    completeReset: async (record, hash, now) => {
      assert.equal(record.user.role, "administrador_general");
      assert.equal(hash, "hash:new password");
      record.usedAt = now;
    },
  }, hasher, {}, settings);
  await auth.completePasswordReset(token, "new password");
  await assert.rejects(auth.completePasswordReset(token, "new password"), { status: 400 });
  reset.usedAt = null;
  reset.generation -= 1;
  await assert.rejects(auth.completePasswordReset(token, "new password"), { status: 400 });
});

test("PSDEL login and new and legacy sessions operate when CADE is unavailable", async () => {
  const areasRead = [];
  const now = new Date();
  const legacy = newToken();
  const current = newSessionToken("PSDEL");
  const unavailable = Object.assign({}, store, {
    findByEmail: async (area, email) => {
      assert.equal(area, "PSDEL");
      return store.findByEmail(area, email);
    },
    findSession: async (area, id) => {
      areasRead.push(area);
      if (area === "CADE") throw new Error("Unavailable");
      if (id === tokenDigest(legacy) || id === tokenDigest(current)) return {
        user: psdel, createdAt: now, lastSeenAt: now, expiresAt: new Date(now.getTime() + 60_000),
        revokedAt: null, credentialVersion: psdel.credentialVersion,
      };
      return null;
    },
  });
  const auth = new AuthService(unavailable, hasher, {}, settings);
  assert.match((await auth.login("PSDEL", psdel.email, "current")).token, /^p\./);
  const sessions = new SessionService(unavailable, settings);
  assert.equal((await sessions.resolve(current)).principal.area, "PSDEL");
  assert.deepEqual(areasRead, ["PSDEL"]);
  assert.equal((await sessions.resolve(legacy)).principal.area, "PSDEL");
  assert.deepEqual(areasRead, ["PSDEL", "CADE", "PSDEL"]);
});

test("scoped analysis preserves the general role and permits reads only in the chosen area", () => {
  const scoped = routeAccess(general, "GET", "PSDEL", [], false);
  assert.equal(scoped.outcome, "allowed");
  assert.equal(scoped.principal.role, "administrador_general");
  assert.equal(scoped.principal.area, "PSDEL");
  const policy = new RecordAccessPolicy();
  assert.equal(policy.canRead(scoped.principal, { area: "CADE", createdById: "other" }), false);
  const record = { area: "PSDEL", createdById: "other" };
  assert.equal(policy.canRead(scoped.principal, record), true);
  assert.equal(policy.canEdit(scoped.principal, record), false);
  assert.equal(routeAccess(general, "POST", "PSDEL", [], false).outcome, "analysis_only");
  assert.equal(routeAccess(general, "GET", undefined, [], false).outcome, "analysis_only");
  assert.equal(routeAccess(general, "PATCH", "session", [general.role], false).outcome, "allowed");
  assert.equal(routeAccess({ ...general, mustChangePassword: true }, "PATCH", "session", [general.role], false).outcome, "password_required");
});

test("CSRF policy requires an accepted origin, header and site on writes", () => {
  const origin = "https://app.example.test";
  assert.equal(permitsCsrfRequest({ method: "GET" }, origin), true);
  assert.equal(permitsCsrfRequest({ method: "PATCH", origin, header: "1", site: "same-origin" }, origin), true);
  assert.equal(permitsCsrfRequest({ method: "POST", origin, header: "1", site: "cross-site" }, origin), false);
  assert.equal(permitsCsrfRequest({ method: "PATCH", origin, header: "1,1" }, origin), false);
});

test("CADE age groups use adjacent UTC date boundaries", () => {
  const date = new Date("2026-11-18T20:00:00Z");
  assert.deepEqual(ageDateRange("0-5", date), {
    gte: new Date("2020-11-19T00:00:00Z"), lt: new Date("2026-11-19T00:00:00Z"),
  });
  assert.deepEqual(ageDateRange("60+", date), { lt: new Date("1966-11-19T00:00:00Z") });
  assert.deepEqual(ageDateRange("0-5", date).gte, ageDateRange("6-11", date).lt);
});

test("PSDEL GAG updates preserve module and ownership checks after splitting the services", async () => {
  const queries = [];
  const db = {
    assertConfigured() {},
    gagGroup: { findFirst: async query => { queries.push(query); return null; } },
  };
  const groups = new PsdelGroupsService(db, new PsdelRecordAccessService(db));
  const user = { ...psdel, role: "user", psdelModule: "gag" };
  await assert.rejects(groups.updateGag({ ...user, area: "CADE" }, "group", {}), { status: 403 });
  await assert.rejects(groups.updateGag({ ...user, psdelModule: "education" }, "group", {}), { status: 403 });
  assert.equal(queries.length, 0);
  await assert.rejects(groups.updateGag(user, "group", {}), { status: 404 });
  assert.deepEqual(queries, [{ where: { id: "group", createdById: user.id } }]);
});

test("PSDEL registrations save only edited quarter details and support historical quarters", async () => {
  const writes = [];
  const tx = {
    psdelPeriod: {
      findUnique: async () => null,
      upsert: async (query) => { writes.push(query); },
    },
    gagQuarterReport: { findFirst: async ({ where }) => where.year === 2025 ? { id: "report" } : null },
    educationSession: { findFirst: async () => ({ id: "session" }) },
    educationParticipant: { create: async () => ({ id: "participant" }) },
    educationAttendance: { upsert: async () => ({ id: "attendance" }) },
    psdelAuditLog: { create: async () => undefined },
  };
  const db = { assertConfigured() {}, $transaction: (callback) => callback(tx) };
  const service = new PsdelService(db, new PsdelRecordAccessService(db), {});
  const user = { ...psdel, role: "user", psdelModule: "gag" };
  const input = { source: "gag", sessionId: "session", participant: { fullName: "Persona de prueba" } };
  const key = { year: 2025, quarter: "Q1" };
  await service.registerParticipant(user, { ...input, period: key });
  assert.equal(writes.length, 0);
  await service.registerParticipant(user, { ...input, period: { ...key, municipality: "Yoro", sponsor: "" } });
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].where, { year_quarter: key });
  assert.deepEqual(writes[0].update, { municipality: "Yoro", sponsor: "", programLead: undefined });
  await assert.rejects(service.registerParticipant(user, { ...input, period: { ...key, year: 2026, sponsor: "Otro" } }), { status: 404 });
  assert.equal(writes.length, 1);
});

test("PSDEL redesigned access allows reading the whole assigned module and limits RSE writes", async () => {
  const { canManage, visibleAreas } = await import("../dist/test-architecture/modules/psdel/monitoring/monitoring-access.js");
  const coordinator = { area: "PSDEL", role: "administrador" };
  const gag = { area: "PSDEL", role: "user", psdelModule: "gag" };
  const rse = { ...gag, psdelModule: "rse" };
  assert.deepEqual(visibleAreas(gag), ["gag"]);
  assert.equal(canManage(gag, "gag-activity", "create"), true);
  assert.equal(canManage(gag, "education-activity", "create"), false);
  assert.equal(canManage(rse, "rse-project", "create"), true);
  assert.equal(canManage(rse, "rse-project", "update"), true);
  assert.equal(canManage(rse, "rse-activity", "create"), true);
  assert.equal(canManage(rse, "rse-activity", "update"), true);
  assert.equal(canManage(rse, "rse-activity", "delete"), false);
  assert.equal(canManage(gag, "gag-person", "delete"), false);
  assert.equal(canManage(coordinator, "gag-person", "delete"), true);
  assert.equal(canManage(rse, "rse-investment", "create"), false);
  assert.equal(canManage(rse, "indicator", "create"), false);
  assert.equal(canManage(coordinator, "rse-investment", "update"), true);
  assert.equal(canManage({ ...coordinator, area: "CADE" }, "rse-project", "create"), false);
});

test("RSE transaction rejects a competing allocation, checks its own limit and credits edits", async () => {
  const { randomUUID } = await import("node:crypto");
  const { Prisma } = await import("../dist/test-architecture/generated/psdel/client.js");
  const { MonitoringService } = await import("../dist/test-architecture/modules/psdel/monitoring/monitoring.service.js");
  const { PrismaMonitoringStore } = await import("../dist/test-architecture/infrastructure/database/prisma-monitoring.store.js");
  const investmentId = randomUUID();
  const rows = [{ id: investmentId, kind: "rse-investment", amount: new Prisma.Decimal(100), data: { name: "Inversión" } }];
  let tail = Promise.resolve();
  let locks = 0;
  let audits = 0;
  const tx = {
    $queryRaw: async (sql) => { assert.match(sql.join(""), /pg_advisory_xact_lock/); locks += 1; },
    psdelAuditLog: { create: async () => { audits += 1; } },
    monitoringRecord: {
      findFirst: async ({ where }) => rows.find((row) => row.id === where.id && row.kind === where.kind),
      aggregate: async ({ where }) => ({
        _sum: { amount: rows.filter((row) => row.kind === where.kind && row.parentId === where.parentId && row.id !== where.id?.not)
          .reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0)) },
      }),
      create: async ({ data }) => {
        assert.equal(locks > 0, true);
        const row = { id: randomUUID(), ...data, amount: new Prisma.Decimal(data.amount) };
        rows.push(row);
        return row;
      },
      update: async ({ where, data }) => {
        const row = rows.find(({ id }) => id === where.id);
        return Object.assign(row, data, { amount: new Prisma.Decimal(data.amount) });
      },
    },
  };
  const db = {
    assertConfigured() {},
    $transaction(work) {
      const next = tail.then(() => work(tx));
      tail = next.catch(() => undefined);
      return next;
    },
  };
  const admin = { id: randomUUID(), area: "PSDEL", role: "administrador" };
  const rse = { id: randomUUID(), area: "PSDEL", role: "user", psdelModule: "rse" };
  const service = new MonitoringService(new PrismaMonitoringStore(db));
  const project = { name: "Proyecto", department: "Copán", firstName: "Nombre", lastName: "Apellido",
    startDate: "2026-11-19", endDate: "2026-12-01", parentId: investmentId, amount: "65" };
  const [first, second] = await Promise.allSettled([
    service.save(rse, "rse-project", project), service.save({ ...rse, id: randomUUID() }, "rse-project", project),
  ]);
  assert.equal(first.status, "fulfilled");
  assert.equal(second.reason?.status, 409);
  assert.match(second.reason.message, /suficientes fondos/);
  await assert.rejects(service.save(rse, "rse-project", { ...project, amount: "100.01" }), /excede el límite/);
  await assert.rejects(service.save({ ...rse, id: randomUUID() }, "rse-project", project, first.value.id), { status: 403 });
  await service.save(admin, "rse-project", { ...project, amount: "30.10" }, first.value.id);
  assert.equal((await service.save(rse, "rse-project", { ...project, amount: "69.90" })).amount, "69.90");
  assert.equal(audits, 3);

  const newActivity = { parentId: first.value.id, date: "2026-11-20", lead: "Encargado", amount: "15.06" };
  const activity = await service.save(rse, "rse-activity", newActivity);
  await assert.rejects(service.save(admin, "rse-activity", newActivity), { status: 409 });
  const exact = await service.save(admin, "rse-activity", { ...newActivity, amount: "15.04" });
  await assert.rejects(service.save(rse, "rse-activity", { ...newActivity, amount: "15.07" }, activity.id), { status: 409 });
  await service.save(rse, "rse-activity", newActivity, activity.id);
  await assert.rejects(service.save(admin, "rse-project", { ...project, amount: "30.09" }, first.value.id), { status: 409 });
  await assert.rejects(service.remove(rse, "rse-activity", activity.id), { status: 403 });
  await assert.rejects(service.save(rse, "rse-activity", newActivity, exact.id), { status: 403 });

  const { buildMonitoringAnalysis } = await import("../dist/test-architecture/modules/psdel/monitoring/monitoring-analysis.js");
  const data = rows.map((row) => ({ ...row, name: row.data.name ?? row.data.lead, amount: row.amount.toFixed(2) }));
  const [section] = buildMonitoringAnalysis(data, ["rse"], {}, true).sections;
  assert.equal(section.finance[0].spent, "100.00");
  assert.equal(section.finance[0].executed, "30.10");
  assert.equal(section.finance[0].remaining, 0);
  assert.equal(section.finance[0].projects.find((item) => item.id === first.value.id).remaining, 0);
  assert.equal(section.totals.activities, 2);
});
