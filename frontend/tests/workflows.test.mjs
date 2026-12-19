import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";
import { createServer } from "vite";
import { chromium, expect } from "@playwright/test";
import { Engine } from "../../backend/src/engine.mjs";
import { TestStore } from "../../backend/tests/test-store.mjs";

let browser, clinical, resources;
const root = fileURLToPath(new URL("../", import.meta.url));
const shots = fileURLToPath(
  new URL("../dist/browser-checks/", import.meta.url),
);
before(async () => {
  clinical = await createServer({
    root,
    configFile: root + "vite.config.mjs",
    server: { host: "127.0.0.1", port: 0 },
    clearScreen: false,
  });
  resources = await createServer({
    root: root + "resources",
    configFile: root + "resources/vite.config.mjs",
    server: { host: "127.0.0.1", port: 0 },
    clearScreen: false,
  });
  await clinical.listen();
  await resources.listen();
  browser = await chromium.launch({
    channel:
      process.env.PLAYWRIGHT_CHANNEL ||
      (process.platform === "win32" ? "msedge" : undefined),
    headless: true,
  });
  await mkdir(shots, { recursive: true });
});
after(async () => {
  await browser?.close();
  await clinical?.close();
  await resources?.close();
});
const url = (server) => `http://127.0.0.1:${server.httpServer.address().port}/`;
async function pageWithErrors() {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { page, errors };
}
async function login(page, email = "nurse@example.test") {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page
    .getByLabel("Password", { exact: true })
    .fill("synthetic-test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "Priority queue",
      exact: true,
      level: 1,
    }),
  ).toBeVisible();
}
async function noOverflow(page) {
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
    "Page must not overflow horizontally",
  );
}

test("authentication: both modules offer signup and never request a role at signin", async () => {
  for (const [server, prefix] of [[clinical, '/auth/'], [resources, '/api/resources/']]) {
    const {page, errors} = await pageWithErrors();
    let registered;
    let loginBody;
    await page.route('**/*', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === prefix + 'signup-options') return route.fulfill({json:{roles:['TRIAGE_NURSE','DOCTOR'],zones:[{id:2,name:'Emergency'}]}});
      if (path === prefix + 'signup') {
        registered = route.request().postDataJSON();
        return route.fulfill({status:201,json:{ok:true}});
      }
      if (path === prefix + 'login') {
        loginBody = route.request().postDataJSON();
        return route.fulfill({status:401,json:{error:'Invalid email or password'}});
      }
      if (path === '/queue' || path === '/api/resources/board') return route.fulfill({status:401,json:{error:'Please sign in'}});
      return route.continue();
    });
    await page.goto(url(server));
    await expect(page.getByRole('heading', {name:'Staff sign in'})).toBeVisible();
    await expect(page.getByLabel('Role', {exact:true})).toHaveCount(0);
    await page.getByLabel('Email', {exact:true}).fill('unknown@example.test');
    await page.getByLabel('Password', {exact:true}).fill('UnknownPass!123');
    await page.getByRole('button', {name:'Sign in',exact:true}).click();
    await expect(page.getByRole('alert')).toContainText('Invalid email or password');
    await expect(page.getByRole('heading', {name:'Staff sign in'})).toBeVisible();
    await page.getByRole('button', {name:'New user? Sign up'}).click();
    await page.getByLabel('Full name').fill('Test Nurse');
    await page.getByLabel('Email', {exact:true}).fill('new@example.test');
    await page.getByLabel('Password', {exact:true}).fill('NewPassword!123');
    await page.getByLabel('Role', {exact:true}).selectOption('TRIAGE_NURSE');
    await page.getByLabel('Zone', {exact:true}).selectOption('2');
    await page.getByRole('button', {name:'Sign up',exact:true}).click();
    await expect.poll(() => registered?.role).toBe('TRIAGE_NURSE');
    await expect.poll(() => loginBody?.email).toBe('new@example.test');
    assert.deepEqual(Object.keys(loginBody).sort(), ['email','password']);
    await page.getByRole('button', {name:'Already registered? Sign in'}).click();
    await expect(page.getByLabel('Role', {exact:true})).toHaveCount(0);
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test("clinical UI: authenticated queue, filters, observation/confirmation, alerts, trends and mobile navigation", async () => {
  const { page, errors } = await pageWithErrors();
  const store = new TestStore();
  const engine = new Engine(store);
  const actor = { id: 4, role: "TRIAGE_NURSE", zone: 2 };
  let signed = false;
  const visit = await engine.register(
    {
      identifier: "UI-001",
      age: 34,
      complaint: "Synthetic presentation",
      mode: "WALK_IN",
    },
    actor,
  );
  await page.route("**/*", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!/^\/(queue|Encounter|auth|events|alerts)(\/|$)/.test(path))
      return route.continue();
    const body = route.request().postDataJSON();
    let value;
    try {
      if (path === "/auth/login") {
        signed = true;
        actor.role = body.email.startsWith("doctor")
          ? "DOCTOR"
          : "TRIAGE_NURSE";
        value = { ok: true };
      } else if (path === "/auth/logout") {
        signed = false;
        value = { ok: true };
      } else if (!signed)
        return route.fulfill({
          status: 401,
          json: { error: "Please sign in" },
        });
      else if (path === "/events")
        return route.fulfill({
          contentType: "text/event-stream",
          body: ": test stream\n\n",
        });
      else if (path === "/queue")
        value = {
          actor,
          queue: await engine.getPriorityQueue(actor.zone),
          alerts: await engine.inbox(actor),
        };
      else if (path === "/Encounter")
        value = await engine.register(body, actor);
      else if (/^\/alerts\//.test(path))
        value = await engine.ack(
          Number(path.split("/")[2]),
          actor,
          body.reason,
        );
      else {
        const [, , id, op] = path.split("/");
        value = op
          ? await engine.change(
              Number(id),
              body,
              actor,
              op === "Observation" ? "observe" : op,
            )
          : await engine.detail(Number(id), actor);
      }
      await route.fulfill({ json: value ?? { ok: true } });
    } catch (e) {
      await route.fulfill({
        status: e.status || 500,
        json: { error: e.message },
      });
    }
  });
  await page.goto(url(clinical));
  await login(page);
  await expect(
    page.getByRole("button", { name: `Open visit ${visit.id}`, exact: true }),
  ).toBeVisible();
  await page.getByLabel("Search patients", { exact: true }).fill("no-match");
  await expect(
    page.getByText("No patients match these filters."),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  await page.screenshot({
    path: shots + "clinical-desktop.png",
    fullPage: true,
  });
  await noOverflow(page);
  await page
    .getByRole("button", { name: `Open visit ${visit.id}`, exact: true })
    .click();
  await page
    .getByRole("button", { name: "Open triage assessment", exact: true })
    .click();
  const vitals = {
    pulse: 92,
    systolic: 128,
    diastolic: 82,
    spo2: 89,
    respiratory: 19,
    temperature: 37.1,
    pain: 3,
    gcs: 15,
  };
  for (const [name, value] of Object.entries(vitals))
    await page.locator(`input[name="${name}"]`).fill(String(value));
  await page
    .getByLabel("Expected resource categories", { exact: true })
    .selectOption("2");
  await page
    .getByRole("button", {
      name: "Record observations and suggest acuity",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", { name: "Confirm acuity", exact: true }),
  ).toBeVisible();
  assert.equal(
    (await engine.detail(visit.id, actor)).visit.level,
    null,
    "Recording an observation must not confirm acuity",
  );
  await page
    .getByLabel("Nurse-confirmed acuity", { exact: true })
    .selectOption("3");
  await page
    .getByRole("button", { name: "Confirm acuity", exact: true })
    .click();
  assert.equal(
    (await engine.detail(visit.id, actor)).visit.level,
    null,
    "Override without reason must not save",
  );
  await page
    .getByLabel("Override reason (required if different from suggestion)", {
      exact: true,
    })
    .fill("Synthetic clinician override for UI validation");
  await page
    .getByRole("button", { name: "Confirm acuity", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Assessment confirmed");
  assert.equal((await engine.detail(visit.id, actor)).visit.level, 3);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "View trend", exact: true }).click();
  await expect(
    page.getByRole("img", { name: "Heart rate (bpm) trend", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Alerts inbox/ }).click();
  await page.getByRole("button", { name: "Acknowledge", exact: true }).click();
  await page
    .getByLabel("Acknowledgement reason", { exact: true })
    .fill("Synthetic alert reviewed");
  await page
    .getByRole("button", { name: "Confirm acknowledgement", exact: true })
    .click();
  await expect(
    page.getByText("No alerts in this zone.", { exact: true }),
  ).toBeVisible();
  assert.equal((await engine.inbox(actor)).length, 0);
  await page
    .getByRole("button", { name: "Priority queue", exact: true })
    .click();
  await page.setViewportSize({ width: 375, height: 812 });
  await noOverflow(page);
  await page.screenshot({
    path: shots + "clinical-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Open navigation", exact: true })
    .click();
  await page.getByRole("button", { name: "Reassessment", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Reassessment", exact: true, level: 1 }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await login(page, "doctor@example.test");
  await expect(
    page.getByRole("button", { name: "New arrival", exact: true }),
  ).toHaveCount(0);
  assert.deepEqual(errors, []);
  await page.close();
  store.db.close();
});

test("resource UI: all screens, persisted assignment, retry token and mobile layout", async () => {
  const { page, errors } = await pageWithErrors();
  let signed = false,
    failNext = false;
  const actions = [];
  const data = {
    u: {
      id: 1,
      sid: 1,
      full_name: "Synthetic Coordinator",
      role: "COORDINATOR",
      staff_type: "NURSE",
      name: "Acute",
      zone: 2,
      pages: [
        "Overview",
        "Queue",
        "Beds",
        "Inbound",
        "Roster",
        "Transfers",
        "Handover",
        "History",
      ],
      ops: [
        "allocate",
        "doctor",
        "release",
        "release_patient",
        "confirm",
        "bed",
        "reserve",
        "cancel",
        "handover",
        "simulate",
        "shift",
        "clock",
      ],
    },
    visits: [
      {
        id: 101,
        zone_id: 2,
        acuity: 2,
        skill: "CARDIAC",
        vitals: "Pulse 92, SpO2 98%",
        arrived: "2026-12-19 10:00:00",
        mins: 20,
        bed: null,
        bid: null,
        doc: null,
      },
    ],
    beds: [
      { id: 1, code: "A-01", state: "AVAILABLE" },
      { id: 2, code: "A-02", state: "AVAILABLE" },
    ],
    staff: [
      {
        id: 2,
        full_name: "Synthetic Doctor",
        staff_type: "DOCTOR",
        skills: "CARDIAC",
        duty: 1,
        cases: 0,
      },
    ],
    alerts: [],
    forecast: [],
    avg: null,
    shifts: [],
    notes: [],
    logs: [],
    summary: "Visit 101 · L2 · Needs bed",
    skills: ["GENERAL", "CARDIAC"],
    decisions: ["DISCHARGE", "ADMIT_ICU"],
    transitions: {
      AVAILABLE: ["CLEANING", "BLOCKED"],
      CLEANING: ["AVAILABLE", "BLOCKED"],
      BLOCKED: ["AVAILABLE", "CLEANING"],
    },
  };
  await page.route("**/api/resources/**", async (route) => {
    const request = route.request(),
      uri = new URL(request.url()),
      body = request.postDataJSON();
    if (uri.pathname.endsWith("/login")) {
      signed = true;
      return route.fulfill({ json: { ok: true } });
    }
    if (uri.pathname.endsWith("/logout")) {
      signed = false;
      return route.fulfill({ json: { ok: true } });
    }
    if (!signed)
      return route.fulfill({ status: 401, json: { error: "Please sign in" } });
    if (uri.pathname.endsWith("/board"))
      return route.fulfill({
        json: { ...data, page: uri.searchParams.get("page") || "Overview" },
      });
    assert.equal(request.headers()["x-relay"], "1");
    actions.push(body);
    if (failNext) {
      failNext = false;
      return route.abort("failed");
    }
    if (body.op === "allocate") {
      const bed = data.beds.find((b) => b.id === Number(body.bed));
      bed.state = "OCCUPIED";
      data.visits[0].bed = bed.code;
      data.visits[0].bid = bed.id;
    }
    if (body.op === "handover")
      data.notes.push({
        id: 1,
        sender: "Synthetic Coordinator",
        receiver: "Synthetic Doctor",
        confirmed_at: "2026-12-19 12:00:00",
        snapshot: body.summary + "\n" + body.tasks,
      });
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto(url(resources));
  await login(page);
  for (const name of [
    "Staff roster",
    "Capacity dashboard",
    "Ambulance pre-alerts",
    "Shift handover",
    "Audit history",
    "Priority queue",
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(
      page.getByRole("heading", { name, exact: true, level: 1 }),
    ).toBeVisible();
  }
  await page.getByRole("button", { name: "Bed board", exact: true }).click();
  await page
    .getByRole("button", { name: "Assign patient", exact: true })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Confirm bed assignment", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Bed board", exact: true, level: 1 }),
  ).toBeVisible();
  assert.equal(actions[0].op, "allocate");
  assert.equal(Number(actions[0].visit), 101);
  assert.equal(Number(actions[0].bed), 1);
  await expect(
    page.getByRole("cell", { name: "Occupied", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Shift handover", exact: true })
    .click();
  await page.getByLabel("Staff member", { exact: true }).selectOption("2");
  await page
    .getByLabel("Pending tasks", { exact: true })
    .fill("Synthetic task for next shift");
  failNext = true;
  await page
    .getByRole("button", { name: "Confirm handover", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Pending operation", exact: true }),
  ).toBeVisible();
  const pendingToken = actions.at(-1).token;
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Pending operation", exact: true }),
  ).toHaveCount(0);
  assert.equal(
    actions.at(-1).token,
    pendingToken,
    "Offline retry must preserve the idempotency token",
  );
  await page
    .getByRole("button", { name: "Priority queue", exact: true })
    .click();
  await page.screenshot({
    path: shots + "resources-desktop.png",
    fullPage: true,
  });
  await noOverflow(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await noOverflow(page);
  await page.screenshot({
    path: shots + "resources-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Open navigation", exact: true })
    .click();
  await page.getByRole("button", { name: "Bed board", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Bed board", exact: true, level: 1 }),
  ).toBeVisible();
  await noOverflow(page);
  assert.deepEqual(errors, []);
  await page.close();
});
