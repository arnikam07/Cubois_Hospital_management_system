import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createClient } from "./resource-test-store.mjs";
const client = (login) => createClient(base, login);
const port = 15000 + Math.floor(Math.random() * 25000);
const db = "relay_test_" + Date.now();
const server = spawn(
  process.execPath,
  [fileURLToPath(new URL("../src/resource-server.mjs", import.meta.url))],
  {
    env: { ...process.env, PORT: port, DB_NAME: db },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
const base = "http://127.0.0.1:" + port + "/api/resources/";
try {
  await new Promise((ok, fail) => {
    server.stdout.on("data", (x) => {
      console.log(x.toString());
      if (x.toString().includes("http://")) ok();
    });
    server.on("exit", () => fail(Error("Server failed to start")));
  });
  const [a, d, e, dr, m] = await Promise.all(
    ["admin", "desk", "desk", "doctor", "medic"].map(client),
  );
  const board = await a.get();
  for (const page of board.u.pages) await a.get(page);
  assert.equal(board.forecast.length, 2);
  assert.equal((await m.get()).visits, undefined);
  await d.get("History", 403);
  assert.deepEqual(
    board.visits.map((v) => v.acuity),
    [2, 2, 3, 3, 4, 5],
  );
  const [x, y] = board.visits.map((v) => v.id);
  await d.act("allocate", { visit: x, bed: 13 }, 409);
  const results = await Promise.all([
    d.act("allocate", { visit: x, bed: 1 }, 0),
    e.act("allocate", { visit: y, bed: 1 }, 0),
  ]);
  assert.deepEqual(results.sort(), [200, 409]);
  const visit = (await a.get()).visits.find((v) => v.bid === 1).id;
  await d.act("allocate", { visit, bed: 2 }, 409);
  await d.act("doctor", { visit, staff: 6 }, 409);
  await d.act("doctor", { visit, staff: 5 });
  const decision = "ADMIT_ICU";
  await d.act("decide", { visit, decision, destination: "ICU" }, 403);
  await dr.act("decide", { visit, decision, destination: "ICU" });
  assert.equal((await d.get()).beds[0].state, "OCCUPIED");
  await d.act("confirm", { visit, decision });
  assert.equal((await d.get()).beds[0].state, "CLEANING");
  await d.act("bed", { bed: 1, old: "CLEANING", state: "AVAILABLE" });
  for (const op of ["cancel", "arrive"]) {
    const p = {
      bed: 1,
      skill: "GENERAL",
      eta: 10,
      vitals: "sample",
      token: randomUUID(),
    };
    await m.act("reserve", p);
    await m.act("reserve", p);
    const { alerts } = await d.get();
    assert.equal(alerts.length, 1);
    await a.act(op, { alert: alerts[0].id, level: 3 });
  }
  await a.act("handover", {
    summary: (await a.get()).summary,
    staff: 2,
    tasks: "Review",
  });
  assert.equal((await a.get("Handover")).notes.length, 1);
  await a.act("simulate", { level: 1, skill: "TRAUMA", vitals: "sample" });
  await a.act("doctor", {
    staff: 7,
    visit: (await a.get()).visits[0].id,
    reason: "Demo override",
  });
  const shift = {
    staff: 5,
    start: "2099-02-01T09:00",
    end: "2099-02-01T17:00",
  };
  await a.act("shift", shift);
  await a.act("shift", shift, 409);
  await a.act("clock", {
    shift: (await a.get("Roster")).shifts[0].id,
    state: "ON_DUTY",
  });
  console.log("All API checks passed");
} finally {
  server.kill();
}
