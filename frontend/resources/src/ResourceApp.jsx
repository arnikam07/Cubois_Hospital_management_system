import React, { useState, useEffect, useRef } from "react";
import { Pages, Context } from "./ResourcePages";
import { Shell, SignIn, Icon, Section, primary, secondary } from "../../src/ui";
import { moduleUrl, initialPage } from "../../src/navigation";

const titles = {
  Overview: "Capacity dashboard",
  Queue: "Priority queue",
  Beds: "Bed board",
  Inbound: "Ambulance pre-alerts",
  Roster: "Staff roster",
  Transfers: "Disposition / transfer",
  Handover: "Shift handover",
  History: "Audit history",
};
const pages = Object.fromEntries(
  Object.entries(titles).map(([key, value]) => [value, key]),
);
const serverPage = (view) =>
  pages[view] ||
  (view === "Confirm bed assignment"
    ? "Beds"
    : view === "New pre-alert"
      ? "Inbound"
      : "Queue");
async function api(route, body) {
  const response = await fetch(
    "/api/resources/" + route,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Relay": "1" },
          body: JSON.stringify(body),
        }
      : {},
  );
  let value;
  try {
    value = await response.json();
  } catch {
    throw Error("The resource server is unavailable. Please retry.");
  }
  if (!response.ok)
    throw Object.assign(Error(value.error || "Request failed"), {
      status: response.status,
    });
  return value;
}
export default function ResourceApp() {
  const [data, set] = useState(null),
    [message, msg] = useState(""),
    [pending, save] = useState(null),
    [busy, lock] = useState(false),
    [loading, setLoading] = useState(true),
    [online, setOnline] = useState(false);
  const [view, setView] = useState("Priority queue"),
    [selection, select] = useState({});
  const version = useRef(0),
    dirty = useRef(false),
    sending = useRef(false);
  async function load(target = "", quiet = false) {
    const id = ++version.current;
    try {
      let next = await api(
        "board" +
          (target ? "?page=" + encodeURIComponent(serverPage(target)) : ""),
      );
      if (!target) {
        const preferred = initialPage(Object.values(titles), "Priority queue");
        if (
          next.u.pages.includes(serverPage(preferred)) &&
          next.page !== serverPage(preferred)
        )
          next = await api(
            "board?page=" + encodeURIComponent(serverPage(preferred)),
          );
        target = next.u.pages.includes(serverPage(preferred))
          ? preferred
          : titles[next.page];
      }
      if (id !== version.current) return false;
      set(next);
      setView(target);
      setOnline(true);
      try {
        save(
          JSON.parse(sessionStorage.getItem("pending" + next.u.id) || "null"),
        );
      } catch {
        save(null);
      }
      if (!quiet) dirty.current = false;
      return true;
    } catch (e) {
      if (id !== version.current) return false;
      if (e.status === 401) {
        set(null);
        save(null);
      } else msg(e.message);
      setOnline(false);
      return false;
    }
  }
  useEffect(() => {
    load().finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!data) return;
    const timer = setInterval(() => {
      if (
        !document.hidden &&
        !dirty.current &&
        !sending.current &&
        !pending &&
        document.activeElement === document.body
      )
        load(view, true);
    }, 15000);
    return () => clearInterval(timer);
  }, [data, view, pending]);
  function queue(value) {
    try {
      sessionStorage.setItem("pending" + data.u.id, JSON.stringify(value));
    } catch {
      msg(
        "Session storage unavailable. Keep this tab open to retry the pending operation.",
      );
    }
    save(value);
  }
  async function go(target, selected) {
    if (sending.current) return;
    if (
      dirty.current &&
      !window.confirm("Leave this form and discard unsaved changes?")
    )
      return;
    if (await load(target)) {
      select(selected || {});
      msg("");
      location.hash = target;
      window.scrollTo(0, 0);
    }
  }
  async function send(body) {
    if (sending.current) return false;
    sending.current = true;
    lock(true);
    try {
      await api("action", body);
      queue(null);
      dirty.current = false;
      msg("Saved · " + body.op);
      await load(view);
      return true;
    } catch (e) {
      if (e instanceof TypeError) {
        queue(body);
        setOnline(false);
        msg("Connection lost. Review the pending operation before retrying.");
      } else {
        msg(e.message);
        if (e.status === 401) {
          version.current++;
          set(null);
          save(null);
        }
      }
      return false;
    } finally {
      sending.current = false;
      lock(false);
    }
  }
  if (loading)
    return (
      <main className="grid min-h-screen place-items-center bg-[#f5f7fb]">
        <p role="status">Loading ED Command…</p>
      </main>
    );
  if (!data)
    return (
      <SignIn
        module="Resource flow"
        otherHref={moduleUrl("triage", "Priority queue")}
        error={message}
        busy={busy}
        loadOptions={() => api("signup-options")}
        submit={async (f, signup) => {
          if (sending.current) return;
          sending.current = true;
          lock(true);
          try {
            const values = Object.fromEntries(f);
            if (signup) await api("signup", values);
            await api("login", {email: values.email, password: values.password});
            msg("");
            await load();
          } catch (e) {
            msg(e.message);
          } finally {
            sending.current = false;
            lock(false);
          }
        }}
      />
    );
  const { u } = data;
  const free = data.beds.filter((b) => b.state === "AVAILABLE");
  const doctors = (data.staff || []).filter(
    (s) => s.duty && s.staff_type === "DOCTOR",
  );
  const can = (op) => u.ops.includes(op);
  const Screen = Pages[view];
  const allowed = u.pages.map((p) => titles[p]);
  const links =
    u.staff_type === "PARAMEDIC"
      ? {}
      : {
          Reassessment: moduleUrl("triage", "Reassessment"),
          "Alerts inbox": moduleUrl("triage", "Alerts inbox"),
        };
  const special = !Object.values(titles).includes(view);
  return (
    <Context.Provider
      value={{
        ...data,
        doctors,
        can,
        free,
        send,
        busy: busy || !!pending,
        go,
        selection,
        view,
      }}
    >
      <Shell
        page={view}
        go={go}
        user={u}
        zone={u.name}
        allowed={allowed}
        links={links}
        online={online}
        notice={message}
        onInput={(e) => {
          if (e.target.closest("form")) dirty.current = true;
        }}
        logout={async () => {
          if (sending.current) return;
          try {
            await api("logout", {});
            version.current++;
            set(null);
            save(null);
            msg("");
          } catch (e) {
            msg(e.message);
          }
        }}
        back={
          special
            ? () =>
                go(
                  view === "Confirm bed assignment"
                    ? "Bed board"
                    : view === "New pre-alert"
                      ? "Ambulance pre-alerts"
                      : "Priority queue",
                )
            : null
        }
        action={
          view === "Priority queue" && can("simulate") ? (
            <button
              className={`${primary} shadow-sm`}
              onClick={() => go("New arrival")}
            >
              <Icon name="plus" size={18} />
              New arrival
            </button>
          ) : view === "Ambulance pre-alerts" && can("reserve") ? (
            <button className={primary} onClick={() => go("New pre-alert")}>
              <Icon name="plus" size={18} />
              New pre-alert
            </button>
          ) : null
        }
      >
        {pending && (
          <Section title="Pending operation">
            <div className="grid gap-3 p-5 text-sm">
              <p>
                Review this unsynced {pending.op} operation before retrying.
              </p>
              <pre className="whitespace-pre-wrap break-words">
                {JSON.stringify(pending, null, 2)}
              </pre>
              <div className="flex gap-2">
                <button
                  className={primary}
                  disabled={busy}
                  onClick={() => send(pending)}
                >
                  Retry
                </button>
                <button
                  className={secondary}
                  disabled={busy}
                  onClick={() => queue(null)}
                >
                  Discard
                </button>
              </div>
            </div>
          </Section>
        )}
        {Screen ? (
          <Screen key={view + JSON.stringify(selection)} />
        ) : (
          <Section title="Unavailable">
            <p className="p-5">
              This page is not available for your assigned role.
            </p>
          </Section>
        )}
      </Shell>
    </Context.Provider>
  );
}
