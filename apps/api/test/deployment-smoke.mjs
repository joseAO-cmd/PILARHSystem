import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";

if (process.env.PILARH_DISPOSABLE_QA !== "1") throw new Error("Usa bases desechables para esta prueba de escritura.");
const port = Number(process.env.API_PORT);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const base = `http://127.0.0.1:${port}/api`;
const origin = process.env.WEB_ORIGIN;
const temporary = process.env.INITIAL_ADMIN_CADE_PASSWORD;
const secure = process.env.AUTH_COOKIE_SECURE === "true";
assert.ok(origin && temporary);
const testId = randomUUID();

async function request(route, { body, cookie, expected = 200, requestOrigin = origin } = {}) {
  const response = await fetch(base + route, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body === undefined ? {} : {
        Origin: requestOrigin,
        "X-Dcm-Request": "1",
        "Content-Type": "application/json",
      }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  assert.ok([expected].flat().includes(response.status), `${route}: HTTP ${response.status}, esperado ${expected}`);
  return { status: response.status, cookie: response.headers.get("set-cookie"), data: response.status === 204 ? null : await response.json() };
}

async function coordinator(area) {
  const email = `${area}TEST@pilarh.org`;
  const login = await request("/auth/login", { body: { email, area, password: temporary } });
  assert.match(login.cookie, secure ? /^__Host-dcm\.sid=/ : /^dcm_session=/);
  assert.match(login.cookie, /; HttpOnly/i);
  assert.match(login.cookie, /; SameSite=Lax/i);
  if (secure) assert.match(login.cookie, /; Secure/i);
  const cookie = login.cookie.split(";")[0];
  assert.equal(login.data.user.role, "administrador");
  assert.equal(login.data.user.area, area);
  const replacement = randomUUID();
  const next = await request("/auth/password/first-change", {
    cookie,
    body: { currentPassword: temporary, newPassword: replacement },
  });
  await request("/auth/me", { cookie, expected: 401 });
  return { cookie: next.cookie.split(";")[0], password: replacement, area, email };
}

await request("/status");
await request("/auth/me", { expected: 401 });
await request("/auth/login", { body: {}, requestOrigin: "https://other.invalid", expected: 403 });
await request("/auth/login", {
  body: { area: "CADE", email: "cadetest@pilarh.org", password: temporary, role: "administrador_general" },
  expected: 400,
});
const cade = await coordinator("CADE");
const psdel = await coordinator("PSDEL");
await request("/psdel/registration-options", { cookie: cade.cookie, expected: 403 });
await request("/projects", { cookie: psdel.cookie, expected: 403 });
console.log("Autenticación, cambio inicial, rotación de cookies, CSRF y aislamiento aprobados.");

const project = {
  name: `Proyecto sintético ${testId}`,
  implementingOrganization: "Organización de QA",
  startDate: "2026-01-01",
};
await request("/projects", { body: { ...project, name: "" }, cookie: cade.cookie, expected: 400 });
const secondDevice = await request("/auth/login", {
  body: { area: cade.area, email: cade.email, password: cade.password },
});
const saves = await Promise.all([
  request("/projects", { body: project, cookie: cade.cookie, expected: [201, 409] }),
  request("/projects", { body: project, cookie: secondDevice.cookie.split(";")[0], expected: [201, 409] }),
  request("/people", { cookie: cade.cookie }),
]);
assert.equal(saves.filter(({ status }) => status === 201).length, 1);
await request("/psdel/gags", { body: { name: `GAG de QA ${testId}`, municipality: "QA" }, cookie: psdel.cookie, expected: 201 });
await request("/psdel/participants", { body: { fullName: `Persona de QA ${testId}` }, cookie: psdel.cookie, expected: 201 });
console.log("Guardado válido e inválido, dos sesiones simultáneas y registros CADE y PSDEL aprobados.");

const reads = ["/projects", "/people", "/groups", "/activities", "/indicators", "/evidences"];
const psdelReads = ["/psdel/gags", "/psdel/pgags", "/psdel/participants", "/psdel/sessions", "/psdel/registration-options"];
const started = performance.now();
await Promise.all([...reads.map((url) => request(url, { cookie: cade.cookie })),
  ...psdelReads.map((url) => request(url, { cookie: psdel.cookie }))]);
console.log(`11 consultas concurrentes autenticadas en ${Math.round(performance.now() - started)} ms.`);

for (const { cookie } of [cade, psdel]) {
  await request("/auth/logout", { body: {}, cookie, expected: 204 });
  await request("/auth/me", { cookie, expected: 401 });
}
