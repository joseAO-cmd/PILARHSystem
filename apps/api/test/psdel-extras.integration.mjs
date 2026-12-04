import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { PsdelPrismaService } from "../dist/infrastructure/database/psdel-prisma.service.js";
import { PasswordHasherService } from "../dist/infrastructure/security/password-hasher.service.js";

const databaseUrl = process.env.PSDEL_EXTRAS_TEST_DATABASE_URL;
const origin = "http://127.0.0.1:8118";

test("PSDEL extra projects, activities and existing person registration work together over HTTP", {
  skip: !databaseUrl && "Set PSDEL_EXTRAS_TEST_DATABASE_URL to a migrated disposable psdel_extras_test database.",
}, async () => {
  assert.match(new URL(databaseUrl).pathname, /^\/psdel_extras_test(?:_[a-z0-9]+)?$/);
  process.env.PSDEL_DATABASE_URL = databaseUrl;
  process.env.DATABASE_URL = "postgresql://localhost:1/unused";
  process.env.WEB_ORIGIN = origin;
  process.env.AUTH_COOKIE_SECURE = "false";
  process.env.NODE_ENV = "test";
  delete process.env.INITIAL_GENERAL_ADMIN;
  for (const area of ["CADE", "PSDEL", "GENERAL"]) {
    delete process.env[`SMTP_USER_${area}`];
    delete process.env[`SMTP_PASSWORD_${area}`];
  }
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  app.setGlobalPrefix("api");
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.listen(0, "127.0.0.1");
  try {
    const db = app.get(PsdelPrismaService);
    const base = await app.getUrl() + "/api";
    const suffix = randomUUID().slice(0, 8);
    const credentials = "Disposable fixture-" + randomUUID();
    const hash = await app.get(PasswordHasherService).hash(credentials);
    const accounts = Object.fromEntries(await Promise.all([
      ["owner", "user", "education"], ["foreign", "user", "gag"], ["rse", "user", "rse"], ["admin", "administrador", null],
    ].map(async ([name, role, psdelModule]) => [name, await db.user.create({
      data: { area: "PSDEL", email: `${name}-${suffix}@example.test`, passwordHash: hash, role, psdelModule },
    })])));
    async function send(method, path, { cookie, body, status = 200 } = {}) {
      const response = await fetch(base + path, { method, headers: {
        Origin: origin, "X-Dcm-Request": "1", ...(cookie ? { Cookie: cookie } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      }, body: body === undefined ? undefined : JSON.stringify(body) });
      const data = response.status === 204 ? undefined : await response.json();
      assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(data)}`);
      return { data, response };
    }
    async function signIn(account) {
      const { response } = await send("POST", "/auth/login", { body: { area: "PSDEL", email: account.email, password: credentials } });
      return response.headers.getSetCookie()[0].split(";")[0];
    }
    const [owner, foreign, rse, admin] = await Promise.all(Object.values(accounts).map(signIn));
    const ext = "/psdel/extras";
    const monitoring = "/psdel/monitoring/records";
    await send("GET", ext + "/projects", { status: 401 });
    const projectData = { name: "Proyecto " + suffix, implementingOrganization: "Equipo de prueba", startDate: "2026-12-01", code: suffix };
    await send("POST", ext + "/projects", { cookie: owner, status: 409, body: { ...projectData, endDate: "2026-11-30" } });
    const { data: project } = await send("POST", ext + "/projects", { cookie: owner, status: 201, body: projectData });
    await send("POST", ext + "/projects", { cookie: owner, status: 409, body: { ...projectData, code: "dup-" + suffix } });
    await send("PATCH", ext + "/projects/" + project.id, { cookie: owner, status: 403, body: projectData });
    const { data: options } = await send("GET", ext + "/projects/options", { cookie: foreign });
    assert.ok(options.some(({ id }) => id === project.id));
    const { data: original } = await send("POST", monitoring + "/education-activity", { cookie: owner, body: {
      name: "Jornada " + suffix, date: "2026-12-02", department: "Copán", lead: "Prueba",
    } });
    const { data: first } = await send("POST", monitoring + "/education-person", { cookie: owner, body: {
      firstName: "Lucía", lastName: "Prueba", department: "Copán", parentId: original.id,
    } });
    const { data: outside } = await send("POST", monitoring + "/gag-person", { cookie: foreign, body: { firstName: "Otra", lastName: "Persona" } });
    const { data: groups } = await send("GET", ext + "/roster/groups", { cookie: owner });
    const roster = groups.find(({ recordId }) => recordId === "Padrón PSDEL");
    assert.ok(roster);
    const { data: namedRoster } = await send("POST", monitoring + "/catalog", { cookie: admin, body: {
      category: "extraOrganization", label: "Organización " + suffix,
    } });
    const { data: activityType } = await send("POST", monitoring + "/catalog", { cookie: admin, body: {
      category: "extraActivityType", label: "Taller " + suffix,
    } });
    const { data: namedMember } = await send("POST", monitoring + "/education-person", { cookie: owner, body: {
      firstName: "Ana", lastName: "De la organización", department: "Copán", extraOrganizationId: namedRoster.id,
    } });
    const { data: namedMembers } = await send("GET", ext + "/roster/groups/" + namedRoster.id + "/participants", { cookie: owner });
    assert.deepEqual(namedMembers.map(({ person }) => person.id), [namedMember.id]);
    const { data: available } = await send("GET", ext + "/roster/groups/" + roster.id + "/participants", { cookie: owner });
    assert.ok(available.some(({ person }) => person.id === first.id));
    assert.ok(!available.some(({ person }) => person.id === outside.id));
    const fields = { projectId: project.id, rosterGroupId: roster.id, activityDate: "2026-12-03", leadTechnician: "Prueba", status: "draft" };
    const where = { projectId: project.id };
    await send("POST", ext + "/activities", { cookie: owner, status: 409, body: { ...fields, activityDate: "2026-11-31", rosterPersonIds: [first.id] } });
    await send("POST", ext + "/activities", { cookie: owner, status: 409, body: { ...fields, rosterGroupId: namedRoster.id, rosterPersonIds: [first.id] } });
    await send("POST", ext + "/activities", { cookie: owner, status: 409, body: { ...fields, rosterParticipants: [] } });
    await send("POST", ext + "/activities", { cookie: owner, status: 404, body: { ...fields, rosterParticipants: [{ personId: outside.id }] } });
    assert.equal(await db.extraActivity.count({ where }), 0);
    const { data: activity } = await send("POST", ext + "/activities", { cookie: owner, status: 201, body: {
      ...fields, typeCatalogId: activityType.id, rosterParticipants: [{ personId: first.id, observations: "Primera", signatureRecorded: false }],
    } });
    assert.match(activity.activityCode, /^ACT-EX-\d+$/);
    assert.equal(activity.type.name, activityType.name);
    await send("DELETE", monitoring + "/catalog/" + activityType.id, { cookie: admin, status: 409 });
    await send("GET", ext + "/activities/" + activity.id, { cookie: foreign, status: 404 });
    await send("POST", ext + "/activities/" + activity.id + "/publish", { cookie: owner, status: 403 });
    const { data: published } = await send("POST", ext + "/activities/" + activity.id + "/publish", { cookie: admin, status: 201 });
    assert.equal(published.status, "active");
    const { data: second } = await send("POST", monitoring + "/education-person", { cookie: owner, body: {
      firstName: "Sara", lastName: "Prueba", parentId: original.id, department: "Copán", extraActivityId: activity.id,
    } });
    assert.equal(second.parentId, original.id);
    assert.equal((await db.monitoringRecord.findUnique({ where: { id: second.id } })).parentId, original.id);
    const { data: history } = await send("GET", ext + "/people/" + second.id + "/activities", { cookie: owner });
    assert.equal(history[0].activity.id, activity.id);
    const { data: participants } = await send("GET", ext + "/activities/" + activity.id + "/participations", { cookie: owner });
    assert.deepEqual(participants.map(({ person, attended }) => [person.firstNames, attended]), [["Lucía", true], ["Sara", true]]);
    await send("PATCH", ext + "/activities/" + activity.id, { cookie: admin, body: {
      ...fields, typeCatalogId: activityType.id, assignedUserIds: [accounts.foreign.id],
    } });
    await send("GET", ext + "/activities/" + activity.id, { cookie: foreign });
    const { data: scopedParticipants } = await send("GET", ext + "/activities/" + activity.id + "/participations", { cookie: foreign });
    assert.deepEqual(scopedParticipants, []);
    await send("PATCH", ext + "/activities/" + activity.id + "/participations/" + participants[0].id, { cookie: owner, body: { attended: false, signatureRecorded: true } });
    await send("POST", ext + "/activities/" + activity.id + "/participations/roster", { cookie: owner, status: 409, body: { participants: [{ personId: second.id }] } });
    await send("POST", ext + "/activities/" + activity.id + "/participations/" + participants[0].id + "/cancel", { cookie: owner, status: 201 });
    assert.equal((await db.extraParticipation.findUnique({ where: { id: participants[0].id } })).attended, false);
    assert.ok((await db.extraParticipation.findUnique({ where: { id: participants[0].id } })).cancelledAt);
    const { data: rsePerson } = await send("POST", monitoring + "/extra-person", { cookie: rse, body: { firstName: "Rosa", lastName: "RSE" } });
    await send("GET", ext + "/people/" + rsePerson.id, { cookie: owner, status: 404 });
    await send("DELETE", ext + "/activities/" + activity.id, { cookie: owner, status: 204 });
    assert.equal(await db.extraParticipation.count({ where: { activityId: activity.id } }), 0);
    assert.ok(await db.monitoringRecord.findUnique({ where: { id: second.id } }));
    const { data: next } = await send("POST", ext + "/activities", { cookie: owner, status: 201, body: { ...fields, rosterPersonIds: [first.id] } });
    assert.equal(Number(next.activityCode.split("-").at(-1)), Number(activity.activityCode.split("-").at(-1)) + 1);
    await send("POST", monitoring + "/gag-person", { cookie: foreign, status: 404, body: {
      firstName: "Fallida", lastName: suffix, extraActivityId: next.id,
    } });
    assert.equal(await db.monitoringRecord.count({ where: { kind: "gag-person", data: { path: ["lastName"], equals: suffix } } }), 0);
    await send("POST", ext + "/projects/" + project.id + "/close", { cookie: admin, status: 201 });
    await send("POST", ext + "/activities", { cookie: owner, status: 409, body: { ...fields, rosterPersonIds: [first.id] } });
    assert.ok(await db.psdelAuditLog.count({ where: { entityId: activity.id, action: "delete" } }));
  } finally {
    await app.close();
  }
});
