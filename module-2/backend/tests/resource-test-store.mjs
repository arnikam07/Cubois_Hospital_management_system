import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
export async function createClient(base, login) {
  let cookie = "";
  async function call(route, body, status = 200) {
    const res = await fetch(base + route, {
      method: body ? "POST" : "GET",
      headers: { "X-Relay": "1", "Content-Type": "application/json", cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.headers.has("set-cookie"))
      cookie = res.headers.get("set-cookie").split(";")[0];
    const result = await res.json();
    if (status)
      assert.equal(
        res.status,
        status,
        route + " " + JSON.stringify(body?.op) + " " + result.error,
      );
    return status ? result : res.status;
  }
  await call("login", { email: login + "@demo.test", password: "FlowDemo!55" });
  return {
    get: (page = "", status) => call("board?page=" + page, null, status),
    act: (op, p, status) =>
      call("action", { op, token: randomUUID(), ...p }, status),
  };
}
