import React, { useState, useEffect, useRef } from "react";

import { Pages, Context } from "./ResourcePages";
import "../css/resource-flow.css";

async function api(route, body) {
  const r = await fetch(
    "/api/resources/" + route,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Relay": "1" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const value = await r.json();
  if (!r.ok) throw Object.assign(Error(value.error), { status: r.status });
  return value;
}
function ResourceApp() {
  const [data, set] = useState(null),
    [message, msg] = useState(""),
    [pending, save] = useState(null),
    [busy, lock] = useState(false);
  const version = useRef(0),
    dirty = useRef(false);
  async function load(page = "", quiet = false) {
    const id = ++version.current;
    try {
      const next = await api("board?page=" + encodeURIComponent(page));
      if (id !== version.current) return;
      set(next);
      save(JSON.parse(sessionStorage.getItem("pending" + next.u.id) || "null"));
      if (!quiet) dirty.current = false;
    } catch (e) {
      if (e.status === 401) set(null);
      else msg(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (!data) return;
    const timer = setInterval(() => {
      if (
        !document.hidden &&
        !dirty.current &&
        !busy &&
        !pending &&
        document.activeElement === document.body
      )
        load(data.page, true);
    }, 15000);
    return () => clearInterval(timer);
  }, [data, busy, pending]);
  function queue(value) {
    sessionStorage.setItem("pending" + data.u.id, JSON.stringify(value));
    save(value);
  }
  async function send(body) {
    if (busy) return;
    lock(true);
    try {
      await api("action", body);
      queue(null);
      msg("Saved · " + body.op);
      await load(data.page);
      return true;
    } catch (e) {
      if (e instanceof TypeError) {
        queue(body);
        msg("Connection lost. Review the pending operation before retrying.");
      } else {
        msg(e.message);
        if (e.status === 401) set(null);
      }
    } finally {
      lock(false);
    }
  }
  const brand = (
    <strong>
      <i>✚</i> Relay ED
    </strong>
  );
  if (!data)
    return (
      <main className="login">
        <section>
          {brand}
          <h1>Shift sign-in</h1>
          <p>Resource allocation & ward flow</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api(
                  "login",
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
                msg("");
                await load();
              } catch (err) {
                msg(err.message);
              }
            }}
          >
            <label>
              Work email
              <input
                type="email"
                name="email"
                placeholder="desk@demo.test"
                required
              />
            </label>
            <label>
              Password
              <input type="password" name="password" required />
            </label>
            <button>Sign in →</button>
          </form>
          <p>Training environment · Fictional data only</p>
          {message && <div className="flash">{message}</div>}
        </section>
      </main>
    );
  const { u, page } = data;
  const Screen = Pages[page];
  const free = data.beds.filter((b) => b.state === "AVAILABLE");
  const doctors = (data.staff || []).filter(
    (s) => s.duty && s.staff_type === "DOCTOR",
  );
  const can = (op) => u.ops.includes(op);
  return (
    <Context.Provider
      value={{ ...data, doctors, can, free, send, busy: busy || !!pending }}
    >
      <aside>
        {brand}
        <small>WARD FLOW</small>
        {u.pages.map((p) => (
          <button
            key={p}
            className={"nav " + (p === page ? "on" : "")}
            onClick={() => {
              msg("");
              load(p);
              window.scrollTo(0, 0);
            }}
          >
            {p}
          </button>
        ))}
        <footer>
          {u.full_name}
          <small>{u.role.replaceAll("_", " ")}</small>
          <button
            onClick={async () => {
              await api("logout", {});
              version.current++;
              set(null);
              msg("");
            }}
          >
            Sign out
          </button>
        </footer>
      </aside>
      <main onInput={() => (dirty.current = true)}>
        <header>
          <div>
            <small>{u.name.toUpperCase()}　/　EMERGENCY DEPARTMENT</small>
            <h1>{page}</h1>
          </div>
          <button onClick={() => load(page)}>↻ Refresh</button>
        </header>
        <p className="notice">
          Simulation only · Use fictional data. Clinicians confirm care
          decisions.
        </p>
        {message && (
          <div role="status" className="flash" onClick={() => msg("")}>
            {message}
          </div>
        )}
        {pending && (
          <section>
            Pending · {pending.op}
            <pre>{JSON.stringify(pending, null, 2)}</pre>
            <button onClick={() => send(pending)}>Retry</button>
            <button onClick={() => queue(null)}>Discard</button>
          </section>
        )}
        <Screen key={page} />
      </main>
    </Context.Provider>
  );
}
export default function ResourceFlow() {
  return (
    <div className="resource-flow">
      <ResourceApp />
    </div>
  );
}
