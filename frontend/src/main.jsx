import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Shell,
  SignIn,
  Icon,
  Badge,
  Acuity,
  Status,
  Table,
  Cell,
  Empty,
  Summary,
  Section,
  FormGrid,
  Input,
  Select,
  Note,
  ClinicalNote,
  acuities,
  field,
  primary,
  secondary,
  panel,
  time,
  ageInMin,
  human,
} from "./ui";
import { moduleUrl, initialPage } from "./navigation";
import "../css/command.css";

const metrics = {
  pulse: "Heart rate (bpm)",
  systolic: "Systolic BP (mmHg)",
  diastolic: "Diastolic BP (mmHg)",
  spo2: "SpO₂ (%)",
  respiratory: "Resp. rate (/min)",
  temperature: "Temperature (°C)",
  pain: "Pain (0–10)",
  gcs: "GCS (3–15)",
};
const limits = {
  pulse: [0, 350],
  systolic: [0, 350],
  diastolic: [0, 250],
  spo2: [0, 100],
  respiratory: [0, 150],
  temperature: [20, 50],
  pain: [0, 10],
  gcs: [3, 15],
};
const clinicalPages = [
  "Priority queue",
  "Reassessment",
  "Alerts inbox",
  "Audit history",
];
const visitLabel = (v) => v.name || `Visit ${v.id}`;
const statusLabel = (v) => (!v.level ? "Awaiting triage" : human(v.status));
async function request(path, data) {
  const response = await fetch(path, {
    method: data ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw Error("The server could not be reached. Please retry.");
  }
  if (!response.ok)
    throw Object.assign(Error(result.error || "Request failed"), {
      status: response.status,
    });
  return result;
}
function Trend({ readings }) {
  const [metric, select] = useState("pulse");
  const rows = readings
      .slice(-20)
      .filter((r) => Number.isFinite(Number(r[metric]))),
    values = rows.map((r) => Number(r[metric])),
    min = Math.min(...values),
    max = Math.max(...values);
  const first = rows[0]?.recorded,
    last = rows.at(-1)?.recorded;
  const points = rows.map((r) => [
    50 + (540 * (r.recorded - first)) / (last - first || 1),
    175 - (130 * (r[metric] - min)) / (max - min || 1),
  ]);
  return (
    <Section
      title="Vitals trend"
      aside={
        <select
          className={`${field} w-auto`}
          aria-label="Measurement"
          value={metric}
          onChange={(e) => select(e.target.value)}
        >
          {Object.entries(metrics).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      }
    >
      {rows.length ? (
        <div className="border-t border-slate-200 p-5">
          <p className="mb-4 text-sm text-slate-600">
            Last {rows.length} recorded observations · {metrics[metric]}
          </p>
          <svg
            viewBox="0 0 620 210"
            className="w-full max-w-3xl"
            role="img"
            aria-label={metrics[metric] + " trend"}
          >
            {[45, 110, 175].map((y, i) => (
              <g key={y}>
                <line x1="42" x2="600" y1={y} y2={y} stroke="#cbd5e1" />
                <text x="5" y={y + 4} fontSize="12" fill="#475569">
                  {(max - ((max - min) * i) / 2).toFixed(1)}
                </text>
              </g>
            ))}
            <polyline
              points={points.map((p) => p.join(",")).join(" ")}
              fill="none"
              stroke="#1d4ed8"
              strokeWidth="3"
            />
            {points.map(([x, y], i) => (
              <g key={i}>
                <circle cx={x} cy={y} r="4" fill="#1d4ed8" />
                <text x={x} y={y - 8} textAnchor="middle" fontSize="12">
                  {values[i]}
                </text>
              </g>
            ))}
          </svg>
          <div className="flex justify-between text-sm text-slate-600">
            <span>{time(first)}</span>
            <span>{time(last)}</span>
          </div>
          <Table headers={["Recorded", metrics[metric]]}>
            {rows.map((r, i) => (
              <tr key={i}>
                <Cell>{new Date(r.recorded).toLocaleString()}</Cell>
                <Cell>{r[metric]}</Cell>
              </tr>
            ))}
          </Table>
        </div>
      ) : (
        <Empty>No vitals recorded yet.</Empty>
      )}
    </Section>
  );
}
function Assessment({ detail, post, reload, message, busy, run }) {
  const [version, setVersion] = useState(detail.visit.version);
  const [level, setLevel] = useState(String(detail.proposal?.suggested || ""));
  async function save(action, body) {
    await post("/Encounter/" + detail.visit.id + "/" + action, {
      ...body,
      version,
    });
    const latest = await reload(detail.visit.id);
    setVersion(latest.visit.version);
    return latest;
  }
  return (
    <>
      <ClinicalNote />
      <FormGrid
        label="Record observations and suggest acuity"
        busy={busy}
        submit={(f) =>
          run(async () => {
            const vitals = Object.fromEntries(
              Object.keys(metrics).map((k) => [k, Number(f.get(k))]),
            );
            const flags = [
              "Chest pain with cardiac history",
              "Unable to speak",
            ].filter((k) => f.get(k));
            const latest = await save("Observation", {
              vitals,
              flags,
              resources: Number(f.get("resources")),
              highRisk: !!f.get("highRisk"),
              lifesaving: !!f.get("lifesaving"),
            });
            setLevel(String(latest.proposal.suggested));
            message(
              "Observation saved. Review the suggestion and explicitly confirm acuity.",
            );
          })
        }
      >
        {Object.entries(metrics).map(([name, label]) => (
          <Input
            key={name}
            label={label}
            type="number"
            name={name}
            step={name === "temperature" ? 0.1 : 1}
            min={limits[name][0]}
            max={limits[name][1]}
          />
        ))}
        {Object.entries({
          "Chest pain with cardiac history": "Chest pain with cardiac history",
          "Unable to speak": "Unable to speak",
          highRisk: "High-risk presentation",
          lifesaving: "Immediate lifesaving intervention needed",
        }).map(([name, label]) => (
          <label
            className="flex items-center gap-2 text-sm font-semibold text-slate-700"
            key={name}
          >
            <input type="checkbox" name={name} />
            {label}
          </label>
        ))}
        <Select
          label="Expected resource categories"
          required
          name="resources"
          value=""
          options={[
            { value: "", label: "Select" },
            { value: "0", label: "None" },
            { value: "1", label: "One" },
            { value: "2", label: "Two or more" },
          ]}
        />
      </FormGrid>
      {detail.proposal && (
        <Section
          title="Confirm acuity"
          aside={<Acuity level={detail.proposal.suggested} />}
        >
          <div className="px-5 pb-4 text-sm text-slate-600">
            Suggested level: {detail.proposal.suggested} ·{" "}
            {acuities[detail.proposal.suggested]}. Review the latest recorded
            observations before confirming.
          </div>
          <FormGrid
            label="Confirm acuity"
            busy={busy}
            submit={(f) =>
              run(async () => {
                await save("confirm", {
                  level: Number(level),
                  reason: String(f.get("reason") || ""),
                });
                message("Assessment confirmed.");
              })
            }
          >
            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              Nurse-confirmed acuity
              <select
                aria-label="Nurse-confirmed acuity"
                className={field}
                required
                value={level}
                onChange={(e) => setLevel(e.target.value)}
              >
                <option value="">Select level</option>
                {acuities.slice(1).map((label, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1} · {label}
                  </option>
                ))}
              </select>
            </label>
            <Note
              label="Override reason (required if different from suggestion)"
              name="reason"
              maxLength={500}
              required={Number(level) !== detail.proposal.suggested}
            />
          </FormGrid>
        </Section>
      )}
      {version !== detail.visit.version && (
        <div className="rounded-lg bg-amber-100 p-4 text-sm">
          This visit has changed. Your inputs have been retained. Review the
          latest observations before retrying.{" "}
          <button
            className={secondary}
            onClick={() => setVersion(detail.visit.version)}
          >
            Use latest visit after review
          </button>
        </div>
      )}
    </>
  );
}
function Audit({ rows }) {
  return (
    <Section title="Activity log">
      <Table headers={["Actor", "Time", "Action", "Reason"]}>
        {rows.map((a) => (
          <tr key={`${a.visit_id}-${a.id}`}>
            <Cell>{a.actor}</Cell>
            <Cell>{new Date(a.at_ms).toLocaleString()}</Cell>
            <Cell>
              {human(a.kind)}
              {a.visit_id && (
                <div className="text-xs text-slate-500">Visit {a.visit_id}</div>
              )}
            </Cell>
            <Cell>
              {a.reason}
              <details className="mt-1 text-xs text-slate-600">
                <summary>Event details</summary>
                <pre className="max-w-lg whitespace-pre-wrap break-words">
                  {a.payload}
                </pre>
              </details>
            </Cell>
          </tr>
        ))}
      </Table>
      {!rows.length && <Empty>No recorded activity for these visits.</Empty>}
    </Section>
  );
}
function App() {
  const [desk, setDesk] = useState(null),
    [detail, setDetail] = useState(null),
    [notice, message] = useState(""),
    [page, setPage] = useState(() =>
      initialPage(clinicalPages, "Priority queue"),
    );
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [online, setOnline] = useState(false),
    [now, setNow] = useState(Date.now);
  const [query, setQuery] = useState(""),
    [priority, setPriority] = useState("All acuities"),
    [status, setStatus] = useState("All statuses"),
    [tab, setTab] = useState("All active"),
    [selectedAlert, setSelectedAlert] = useState(null);
  const selected = useRef(null),
    generation = useRef(0),
    lock = useRef(false),
    cache = useRef({});
  const userId = desk?.actor.id;
  function signedOut() {
    setPage("Priority queue");
    setSelectedAlert(null);
    generation.current++;
    selected.current = null;
    cache.current = {};
    setDetail(null);
    setDesk(null);
    setOnline(false);
  }
  async function load() {
    const stamp = ++generation.current;
    const next = await request("/queue");
    const details = await Promise.all(
      next.queue.map((v) => request("/Encounter/" + v.id)),
    );
    if (stamp !== generation.current) return;
    cache.current = Object.fromEntries(details.map((d) => [d.visit.id, d]));
    setDesk({
      ...next,
      queue: next.queue.map((v) => ({ ...v, ...cache.current[v.id]?.visit })),
    });
    if (selected.current && cache.current[selected.current])
      setDetail(cache.current[selected.current]);
    setOnline(true);
  }
  async function open(id) {
    generation.current++;
    selected.current = id;
    const d = await request("/Encounter/" + id);
    cache.current[id] = d;
    if (selected.current === id) setDetail(d);
    return d;
  }
  async function run(fn) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    message("");
    try {
      return await fn();
    } catch (e) {
      if (e.status === 401) signedOut();
      if (e instanceof TypeError) setOnline(false);
      message(e.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    load()
      .catch((e) => {
        if (e.status !== 401) message(e.message);
      })
      .finally(() => setLoading(false));
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    let timer;
    async function listen() {
      try {
        const response = await fetch("/events", { signal: controller.signal });
        if (response.status === 401) {
          signedOut();
          return;
        }
        if (!response.ok) throw Error("Connection failed");
        const reader = response.body.getReader();
        while (!(await reader.read()).done) {
          if (controller.signal.aborted) return;
          await load();
        }
      } catch (e) {
        if (controller.signal.aborted) return;
        if (e.status === 401) {
          signedOut();
          return;
        }
      }
      if (controller.signal.aborted) return;
      setOnline(false);
      timer = setTimeout(listen, 3000);
    }
    listen();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [userId]);
  function go(view) {
    setPage(view);
    message("");
    if (clinicalPages.includes(view)) {
      location.hash = view;
      selected.current = null;
      setDetail(null);
    }
  }
  const showPatient = (id) =>
    run(async () => {
      await open(id);
      go("Patient details");
    });
  if (loading)
    return (
      <main className="grid min-h-screen place-items-center bg-[#f5f7fb]">
        <p role="status">Loading ED Command…</p>
      </main>
    );
  if (!desk)
    return (
      <SignIn
        module="Clinical triage"
        otherHref={moduleUrl("resources", "Priority queue")}
        busy={busy}
        error={notice}
        loadOptions={() => request("/auth/signup-options")}
        submit={(f, signup) =>
          run(async () => {
            const values = Object.fromEntries(f);
            if (signup) await request("/auth/signup", values);
            await request("/auth/login", {email: values.email, password: values.password});
            await load();
          })
        }
      />
    );
  const nurse = desk.actor.role === "TRIAGE_NURSE";
  const rows = desk.queue,
    reassess = rows.filter((v) => v.overdue),
    alerts = desk.alerts;
  const filtered = rows.filter(
    (v) =>
      (!query ||
        `${visitLabel(v)} ${v.id} ${v.complaint || ""}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())) &&
      (priority === "All acuities" || acuities[v.level || 0] === priority) &&
      (status === "All statuses" || statusLabel(v) === status) &&
      (tab !== "Awaiting triage" || !v.level) &&
      (tab !== "Reassessment due" || v.overdue),
  );
  const links = Object.fromEntries(
    [
      "Ambulance pre-alerts",
      "Bed board",
      "Staff roster",
      "Capacity dashboard",
      "Shift handover",
    ].map((p) => [p, moduleUrl("resources", p)]),
  );
  const queueTable = (
    <>
      <Table
        headers={[
          "Patient / visit",
          "Confirmed acuity",
          "Score",
          "Arrival",
          "Status",
          "Zone",
          "Alerts",
          "Open",
        ]}
      >
        {filtered.map((v) => (
          <tr key={v.id} className="hover:bg-blue-50/50">
            <Cell>
              <button
                className="block min-h-11 whitespace-nowrap text-left font-bold text-slate-900 hover:text-blue-800"
                onClick={() => showPatient(v.id)}
              >
                {visitLabel(v)}
                <span className="block text-sm font-normal text-slate-600">
                  {v.complaint || `ED-${v.id}`} · {v.age ?? "—"} yrs
                </span>
              </button>
            </Cell>
            <Cell>
              <Acuity level={v.level} />
            </Cell>
            <Cell>
              <span className="font-semibold tabular-nums">
                {v.score ?? "—"}
              </span>
            </Cell>
            <Cell>
              <div className="font-medium tabular-nums">{time(v.arrived)}</div>
              <div className="whitespace-nowrap text-slate-600">
                {ageInMin(now, v.arrived)} min ago
              </div>
            </Cell>
            <Cell>
              <Status value={statusLabel(v)} />
            </Cell>
            <Cell>Zone {v.zone_id}</Cell>
            <Cell>
              {alerts.some((a) => a.visit_id === v.id) || v.overdue ? (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-amber-900">
                  <Icon name={v.overdue ? "clock" : "warn"} size={15} />
                  {v.overdue ? "Review due" : "Open alert"}
                </span>
              ) : (
                "—"
              )}
            </Cell>
            <Cell>
              <button
                className="grid size-11 place-items-center rounded-md text-slate-600 hover:bg-blue-100 hover:text-blue-800"
                aria-label={`Open visit ${v.id}`}
                onClick={() => showPatient(v.id)}
              >
                <Icon name="right" size={17} />
              </button>
            </Cell>
          </tr>
        ))}
      </Table>
      {!filtered.length && (
        <Empty>
          No patients match these filters.
          <button
            className={secondary}
            onClick={() => {
              setQuery("");
              setPriority("All acuities");
              setStatus("All statuses");
              setTab("All active");
            }}
          >
            Clear filters
          </button>
        </Empty>
      )}
    </>
  );
  const latest = detail?.observations.at(-1);
  const visit = detail?.visit;
  const queuedVisit = rows.find((v) => v.id === visit?.id);
  let body;
  if (page === "Priority queue")
    body = (
      <>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Summary
            label="Active visits"
            value={rows.length}
            icon="users"
            caption="In selected zones"
            tone="bg-blue-100 text-blue-800"
          />
          <Summary
            label="High acuity"
            value={rows.filter((v) => v.level === 1 || v.level === 2).length}
            icon="pulse"
            caption="Confirmed levels 1–2"
            tone="bg-rose-100 text-rose-800"
          />
          <Summary
            label="Reassessments due"
            value={reassess.length}
            icon="clock"
            caption="Require a clinician review"
            tone="bg-amber-100 text-amber-900"
          />
          <Summary
            label="Open alerts"
            value={alerts.length}
            icon="bell"
            caption="Awaiting acknowledgement"
            tone="bg-violet-100 text-violet-800"
          />
        </div>
        <section className={`${panel} overflow-hidden`}>
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 pb-2">
            <h2 className="text-lg font-bold tracking-tight">
              Active patient queue
            </h2>
            <Badge tone="bg-blue-50 text-blue-800">
              Sorted by confirmed acuity
            </Badge>
          </div>
          <div
            className="flex flex-wrap gap-x-4 border-b border-slate-200 px-5"
            aria-label="Queue filters"
          >
            {[
              ["All active", rows.length],
              ["Awaiting triage", rows.filter((v) => !v.level).length],
              ["Reassessment due", reassess.length],
            ].map(([t, n]) => (
              <button
                key={t}
                type="button"
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
                className={`flex min-h-11 items-center gap-2 border-b-2 px-1 text-sm font-semibold ${tab === t ? "border-blue-700 text-blue-800" : "border-transparent text-slate-600 hover:text-slate-900"}`}
              >
                {t}
                <Badge
                  tone={tab === t ? "bg-blue-100 text-blue-800" : undefined}
                >
                  {n}
                </Badge>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2.5 px-5 py-3.5">
            <label className="relative min-w-56 flex-1">
              <span className="sr-only">Search patients</span>
              <span className="pointer-events-none absolute top-3 left-3 text-slate-500">
                <Icon name="search" size={18} />
              </span>
              <input
                className={`${field} pl-9`}
                placeholder="Search patient, ID, or complaint…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <select
              aria-label="Filter by acuity"
              className={`${field} w-auto`}
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              {["All acuities", ...acuities].map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              className={`${field} w-auto`}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {[
                ...new Set([
                  "All statuses",
                  "Waiting",
                  "Awaiting triage",
                  "Triaged",
                  "In treatment",
                  ...rows.map(statusLabel),
                ]),
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          {queueTable}
          <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 px-5 py-3 text-sm text-slate-600">
            <span>
              Showing {filtered.length} of {rows.length} active visits
            </span>
            <span>Synthetic patients · Training environment</span>
          </div>
        </section>
        <ClinicalNote />
      </>
    );
  else if (page === "New arrival")
    body = (
      <FormGrid
        label="Register arrival"
        busy={busy}
        submit={(f) =>
          run(async () => {
            const d = Object.fromEntries(f);
            d.age = Number(d.age);
            let result;
            try {
              result = await request("/Encounter", d);
            } catch (e) {
              if (e.status !== 409 || !window.confirm(e.message)) throw e;
              result = await request("/Encounter", {
                ...d,
                confirmDuplicate: true,
              });
            }
            await load();
            await open(result.id);
            go("Patient details");
            message("Arrival registered. Acuity is unconfirmed.");
          })
        }
      >
        <Input label="Patient ID" name="identifier" maxLength={64} />
        <Input label="Age (years)" type="number" name="age" min={0} max={125} />
        <Input label="Presenting complaint" name="complaint" maxLength={255} />
        <Select
          label="Arrival mode"
          name="mode"
          options={[
            { value: "WALK_IN", label: "Walk-in" },
            { value: "AMBULANCE", label: "Ambulance" },
          ]}
        />
        <Input
          label="Zone"
          name="zone"
          value={`Zone ${desk.actor.zone}`}
          readOnly
        />
      </FormGrid>
    );
  else if (page === "Patient details" && detail)
    body = (
      <>
        <Section
          title={visitLabel(visit)}
          aside={<Acuity level={visit.level} />}
        >
          <div className="grid gap-4 border-t border-slate-200 p-5 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Presenting complaint", visit.complaint],
              [
                "Arrival",
                `${time(queuedVisit?.arrived || visit.arrived)} · ${human(visit.mode || "Not recorded")}`,
              ],
              ["Age and zone", `${visit.age} years · Zone ${visit.zone_id}`],
              ["Visit status", statusLabel(visit)],
            ].map(([k, v]) => (
              <div key={k}>
                <div className="text-sm text-slate-600">{k}</div>
                <div className="mt-1 font-semibold">{v}</div>
              </div>
            ))}
          </div>
        </Section>
        <Section
          title="Latest vitals"
          aside={
            <button className={secondary} onClick={() => go("Vitals trend")}>
              View trend
            </button>
          }
        >
          <div className="grid gap-3 border-t border-slate-200 p-5 sm:grid-cols-3 xl:grid-cols-5">
            {Object.entries(metrics).map(([k, label]) => (
              <div key={k} className="rounded-lg bg-slate-50 p-3">
                <div className="text-sm text-slate-600">{label}</div>
                <div className="mt-1 font-bold">{latest?.[k] ?? "—"}</div>
              </div>
            ))}
          </div>
        </Section>
        <Section title="Visit history">
          <div className="grid gap-2 border-t border-slate-200 p-5 text-sm text-slate-700">
            {latest
              ? `Last observation at ${time(latest.recorded)}.`
              : "No clinical observations recorded."}
            {queuedVisit?.overdue && <Status value="Due" />}
          </div>
        </Section>
        <div className="flex flex-wrap gap-2">
          {nurse && (
            <button className={primary} onClick={() => go("Triage assessment")}>
              Open triage assessment
            </button>
          )}
          <a
            className={secondary}
            href={moduleUrl("resources", "Disposition / transfer")}
          >
            Disposition / transfer
          </a>
        </div>
        <Audit rows={detail.audit} />
      </>
    );
  else if (page === "Triage assessment" && detail && nurse)
    body = (
      <Assessment
        key={detail.visit.id}
        detail={detail}
        reload={open}
        post={request}
        message={message}
        busy={busy}
        run={run}
      />
    );
  else if (page === "Vitals trend" && detail)
    body = <Trend readings={detail.observations} />;
  else if (page === "Reassessment")
    body = (
      <Section
        title="Due for review"
        aside={<Badge>{reassess.length} due</Badge>}
      >
        <Table
          headers={[
            "Patient",
            "Acuity",
            "Zone",
            "Last review",
            "Due status",
            "Action",
          ]}
        >
          {reassess.map((v) => (
            <tr key={v.id}>
              <Cell>{visitLabel(v)}</Cell>
              <Cell>
                <Acuity level={v.level} />
              </Cell>
              <Cell>Zone {v.zone_id}</Cell>
              <Cell>
                {time(cache.current[v.id]?.observations.at(-1)?.recorded)}
              </Cell>
              <Cell>
                <Status value="Due" />
              </Cell>
              <Cell>
                <button
                  className={secondary}
                  onClick={() =>
                    run(async () => {
                      await open(v.id);
                      go(nurse ? "Triage assessment" : "Patient details");
                    })
                  }
                >
                  {nurse ? "Review patient" : "View patient"}
                </button>
              </Cell>
            </tr>
          ))}
        </Table>
        {!reassess.length && <Empty>No reassessments are currently due.</Empty>}
      </Section>
    );
  else if (page === "Alerts inbox")
    body = (
      <Section
        title="Clinical alerts"
        aside={<Badge>{alerts.length} open</Badge>}
      >
        <Table headers={["Patient", "Reason", "Escalation", "Acknowledgement"]}>
          {alerts.map((a) => (
            <tr key={a.id}>
              <Cell>Visit {a.visit_id}</Cell>
              <Cell>{a.reason}</Cell>
              <Cell>{human(a.recipient || desk.actor.role)}</Cell>
              <Cell>
                <button
                  className={secondary}
                  onClick={() => {
                    setSelectedAlert(a);
                    go("Acknowledge alert");
                  }}
                >
                  Acknowledge
                </button>
              </Cell>
            </tr>
          ))}
        </Table>
        {!alerts.length && <Empty>No alerts in this zone.</Empty>}
      </Section>
    );
  else if (page === "Acknowledge alert" && selectedAlert)
    body = (
      <>
        <Section title={`Visit ${selectedAlert.visit_id}`}>
          <p className="px-5 pb-5 text-sm">{selectedAlert.reason}</p>
        </Section>
        <FormGrid
          label="Confirm acknowledgement"
          busy={busy}
          submit={(f) =>
            run(async () => {
              await request("/alerts/" + selectedAlert.id + "/ack", {
                reason: String(f.get("reason")).trim(),
              });
              await load();
              go("Alerts inbox");
              message("Alert acknowledged.");
            })
          }
        >
          <Note
            label="Acknowledgement reason"
            name="reason"
            maxLength={500}
            required
          />
        </FormGrid>
      </>
    );
  else if (page === "Audit history")
    body = (
      <Audit
        rows={Object.values(cache.current)
          .flatMap((d) => d.audit)
          .sort((a, b) => b.at_ms - a.at_ms)}
      />
    );
  else body = <Empty>Select a visit from the priority queue.</Empty>;
  return (
    <Shell
      page={page}
      go={go}
      user={desk.actor}
      zone={`Zone ${desk.actor.zone}`}
      allowed={clinicalPages}
      links={links}
      alerts={alerts.length}
      online={online}
      notice={notice}
      logout={() =>
        run(async () => {
          await request("/auth/logout", {});
          signedOut();
          message("");
        })
      }
      back={
        !clinicalPages.includes(page)
          ? () =>
              go(
                ["Triage assessment", "Vitals trend"].includes(page)
                  ? "Patient details"
                  : page === "Acknowledge alert"
                    ? "Alerts inbox"
                    : "Priority queue",
              )
          : null
      }
      action={
        page === "Priority queue" && nurse ? (
          <button
            className={`${primary} shadow-sm`}
            onClick={() => go("New arrival")}
          >
            <Icon name="plus" size={18} />
            New arrival
          </button>
        ) : null
      }
    >
      {body}
    </Shell>
  );
}
createRoot(document.getElementById("root")).render(<App />);
