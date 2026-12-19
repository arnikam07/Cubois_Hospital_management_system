import React, { createContext, useContext, useState, useRef } from "react";
import {
  Icon,
  Badge,
  Acuity,
  Status,
  Table,
  Cell,
  Empty,
  Summary,
  Section,
  Input,
  Select,
  Note,
  ClinicalNote,
  acuities,
  dots,
  field,
  primary,
  secondary,
  panel,
  time,
  human,
} from "../../src/ui";
export const Context = createContext(null);
const useBoard = () => useContext(Context);
const visitName = (v) => `Visit ${v.id}`;
const visitStatus = (v) =>
  v.decision ? "Disposition pending" : v.bed ? "In treatment" : "Waiting";
function Action({ op, values = {}, children, label, after, confirm }) {
  const { busy, send, can } = useBoard();
  const token = useRef(null);
  if (!can(op)) return null;
  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        if (confirm && !window.confirm(confirm)) return;
        const form = e.currentTarget;
        const payload = {
          ...Object.fromEntries(new FormData(form)),
          ...values,
          op,
        };
        const signature = JSON.stringify(payload);
        if (token.current?.signature !== signature)
          token.current = { signature, id: crypto.randomUUID() };
        if (await send({ ...payload, token: token.current.id })) {
          token.current = null;
          form.reset();
          if (after) after();
        }
      }}
    >
      <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2" disabled={busy}>
        {children}
      </fieldset>
      <div>
        <button className={primary} disabled={busy} type="submit">
          {busy ? "Saving…" : label}
        </button>
      </div>
    </form>
  );
}
const options = (items) =>
  items.map((i) => ({ value: i.id ?? i, label: i.label ?? i }));
function StaffList({ outgoing = false }) {
  const { staff = [], u } = useBoard();
  return (
    <Select
      label="Staff member"
      name="staff"
      required
      options={[
        { value: "", label: "Select staff" },
        ...staff
          .filter((s) => !outgoing || s.id !== u.sid)
          .map((s) => ({ value: s.id, label: s.full_name })),
      ]}
    />
  );
}
function Intake() {
  const { skills } = useBoard();
  return (
    <>
      <Select label="Required clinical skill" name="skill" options={skills} />
      <Input label="Recorded vitals" name="vitals" maxLength={500} />
    </>
  );
}
function Level() {
  return (
    <Select
      label="Clinician-confirmed acuity"
      name="level"
      required
      options={[
        { value: "", label: "Select confirmed level" },
        ...acuities
          .slice(1)
          .map((label, i) => ({ value: i + 1, label: `${i + 1} · ${label}` })),
      ]}
    />
  );
}
function Queue() {
  const { visits = [], free, alerts = [], go, can } = useBoard();
  const [query, setQuery] = useState(""),
    [priority, setPriority] = useState("All acuities"),
    [status, setStatus] = useState("All statuses"),
    [tab, setTab] = useState("All active");
  const filtered = visits.filter(
    (v) =>
      (!query ||
        `${visitName(v)} ${v.skill} ${v.vitals} ${v.doctor || ""}`
          .toLowerCase()
          .includes(query.toLowerCase().trim())) &&
      (priority === "All acuities" || acuities[v.acuity] === priority) &&
      (status === "All statuses" || visitStatus(v) === status) &&
      (tab !== "Awaiting bed" || !v.bed) &&
      (tab !== "Awaiting doctor" || !v.doc),
  );
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Summary
          label="Active visits"
          value={visits.length}
          icon="users"
          caption="In selected zones"
          tone="bg-blue-100 text-blue-800"
        />
        <Summary
          label="High acuity"
          value={visits.filter((v) => v.acuity <= 2).length}
          icon="pulse"
          caption="Confirmed levels 1–2"
          tone="bg-rose-100 text-rose-800"
        />
        <Summary
          label="Available beds"
          value={free.length}
          icon="bed"
          caption="Ready for assignment"
          tone="bg-emerald-100 text-emerald-900"
        />
        <Summary
          label="Inbound pre-alerts"
          value={alerts.length}
          icon="truck"
          caption="Awaiting arrival"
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
        <div className="flex flex-wrap gap-x-4 border-b border-slate-200 px-5">
          {[
            ["All active", visits.length],
            ["Awaiting bed", visits.filter((v) => !v.bed).length],
            ["Awaiting doctor", visits.filter((v) => !v.doc).length],
          ].map(([t, n]) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              aria-pressed={tab === t}
              className={`flex min-h-11 items-center gap-2 border-b-2 px-1 text-sm font-semibold ${tab === t ? "border-blue-700 text-blue-800" : "border-transparent text-slate-600"}`}
            >
              {t}
              <Badge tone={tab === t ? "bg-blue-100 text-blue-800" : undefined}>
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
            {["All acuities", ...acuities.slice(1)].map((a) => (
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
              "All statuses",
              "Waiting",
              "In treatment",
              "Disposition pending",
            ].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </div>
        <Table
          headers={[
            "Patient / visit",
            "Confirmed acuity",
            "Arrival",
            "Status",
            "Bed",
            "Doctor",
            "Open",
          ]}
        >
          {filtered.map((v) => (
            <tr key={v.id} className="hover:bg-blue-50/50">
              <Cell>
                <button
                  className="block min-h-11 whitespace-nowrap text-left font-bold text-slate-900 hover:text-blue-800"
                  onClick={() => go("Patient details", { visit: v.id })}
                >
                  {visitName(v)}
                  <span className="block text-sm font-normal text-slate-600">
                    ED-{v.id} · {human(v.skill)}
                  </span>
                </button>
              </Cell>
              <Cell>
                <Acuity level={v.acuity} />
              </Cell>
              <Cell>
                <div className="font-medium tabular-nums">
                  {time(v.arrived)}
                </div>
                <div className="whitespace-nowrap text-slate-600">
                  {v.mins} min ago
                </div>
              </Cell>
              <Cell>
                <Status value={visitStatus(v)} />
              </Cell>
              <Cell>{v.bed || "—"}</Cell>
              <Cell>{v.doctor || "Unassigned"}</Cell>
              <Cell>
                <button
                  className="grid size-11 place-items-center rounded-md text-slate-600 hover:bg-blue-100"
                  aria-label={`Open visit ${v.id}`}
                  onClick={() => go("Patient details", { visit: v.id })}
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
        <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 px-5 py-3 text-sm text-slate-600">
          <span>
            Showing {filtered.length} of {visits.length} active visits
          </span>
          <button
            className="font-semibold text-blue-800"
            onClick={() => go("Disposition / transfer")}
          >
            Disposition / transfer →
          </button>
        </div>
      </section>
      <ClinicalNote />
    </>
  );
}
function NewArrival() {
  const { go } = useBoard();
  return (
    <Section title="Register training arrival">
      <div className="border-t border-slate-200 p-5">
        <p className="mb-4 text-sm text-slate-600">
          Record a synthetic resource-flow visit with its clinician-confirmed
          acuity. Clinical triage registration remains in the clinical module.
        </p>
        <Action
          op="simulate"
          label="Register arrival"
          after={() => go("Priority queue")}
        >
          <Level />
          <Intake />
        </Action>
      </div>
    </Section>
  );
}
function Patient() {
  const {
    visits = [],
    selection,
    go,
    can,
    doctors,
    u,
    decisions,
    free,
  } = useBoard();
  const v = visits.find((v) => v.id === selection.visit);
  if (!v)
    return (
      <Empty>
        This visit is no longer active. Return to the priority queue.
      </Empty>
    );
  return (
    <>
      <Section title={visitName(v)} aside={<Acuity level={v.acuity} />}>
        <div className="grid gap-4 border-t border-slate-200 p-5 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Required skill", human(v.skill)],
            ["Arrival", `${time(v.arrived)} · ${v.mins} min ago`],
            [
              "Bed / doctor",
              `${v.bed || "Needs bed"} / ${v.doctor || "Needs doctor"}`,
            ],
            ["Visit status", visitStatus(v)],
          ].map(([k, value]) => (
            <div key={k}>
              <div className="text-sm text-slate-600">{k}</div>
              <div className="mt-1 font-semibold">{value}</div>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Latest vitals">
        <p className="border-t border-slate-200 p-5 text-sm">
          {v.vitals || "Not recorded"}
        </p>
      </Section>
      {!v.decision && (
        <>
          {!v.bed && can("allocate") && (
            <div>
              <button
                className={primary}
                disabled={!free.length}
                onClick={() => go("Confirm bed assignment", { visit: v.id })}
              >
                Assign bed
              </button>
              {!free.length && (
                <p className="mt-2 text-sm text-slate-600">
                  No available beds.
                </p>
              )}
            </div>
          )}
          {v.doc
            ? can("release") && (
                <Section title="Assigned clinician">
                  <div className="p-5">
                    <Action
                      op="release"
                      values={{ visit: v.id, staff: v.doc }}
                      label="Release doctor"
                      confirm="Release the assigned doctor from this visit?"
                    />
                  </div>
                </Section>
              )
            : can("doctor") && (
                <Section title="Assign clinician">
                  <div className="p-5">
                    <Action
                      op="doctor"
                      values={{ visit: v.id }}
                      label="Confirm doctor assignment"
                    >
                      <Select
                        label="Doctor"
                        name="staff"
                        required
                        options={[
                          { value: "", label: "Choose doctor" },
                          ...doctors
                            .filter(
                              (s) =>
                                can("override") ||
                                (s.skills || "").includes(v.skill),
                            )
                            .map((s) => ({
                              value: s.id,
                              label: `${s.full_name} · ${s.cases} cases${(s.skills || "").includes(v.skill) ? "" : " · Skill override"}`,
                            })),
                        ]}
                      />
                      {can("override") && (
                        <Input
                          label="Skill override reason"
                          name="reason"
                          required={false}
                        />
                      )}
                    </Action>
                  </div>
                </Section>
              )}
          {v.doc === u.sid && can("decide") && (
            <Section title="Disposition / transfer">
              <div className="p-5">
                <Action
                  op="decide"
                  values={{ visit: v.id }}
                  label="Record disposition"
                  after={() => go("Disposition / transfer")}
                >
                  <Select
                    label="Disposition"
                    name="decision"
                    required
                    options={[
                      { value: "", label: "Select disposition" },
                      ...decisions.map((d) => ({ value: d, label: human(d) })),
                    ]}
                  />
                  <Input label="Destination" name="destination" />
                </Action>
              </div>
            </Section>
          )}
        </>
      )}
      {v.decision && (
        <Section title="Disposition / transfer">
          <div className="grid gap-4 p-5">
            <p>
              {human(v.decision)} → {v.destination}
            </p>
            <Action
              op="confirm"
              values={{ visit: v.id, decision: v.decision }}
              label="Confirm disposition"
              confirm="Confirm this disposition and release the patient?"
              after={() => go("Priority queue")}
            />
          </div>
        </Section>
      )}
    </>
  );
}
function Beds() {
  const { beds, visits = [], u, free, can, go, transitions } = useBoard();
  return (
    <Section
      title="Bed inventory"
      aside={
        <Badge tone="bg-emerald-100 text-emerald-900">
          {free.length} available
        </Badge>
      }
    >
      <Table
        headers={[
          "Bed",
          "Zone",
          "Status",
          "Patient ID",
          "Assignment",
          "Readiness",
        ]}
      >
        {beds.map((b) => {
          const v = visits.find((v) => v.bid === b.id);
          return (
            <tr key={b.id}>
              <Cell>
                <strong>{b.code}</strong>
              </Cell>
              <Cell>{u.name}</Cell>
              <Cell>
                <Status value={b.state} />
              </Cell>
              <Cell>{v ? `ED-${v.id}` : "—"}</Cell>
              <Cell>
                {b.state === "AVAILABLE" && can("allocate") ? (
                  <button
                    className={secondary}
                    onClick={() => go("Confirm bed assignment", { bed: b.id })}
                  >
                    Assign patient
                  </button>
                ) : v ? (
                  <div className="grid gap-2">
                    <button
                      className={secondary}
                      onClick={() => go("Patient details", { visit: v.id })}
                    >
                      View patient
                    </button>
                    <Action
                      op={v.decision ? "confirm" : "release_patient"}
                      values={
                        v.decision
                          ? { visit: v.id, decision: v.decision }
                          : { visit: v.id }
                      }
                      label="Release patient"
                      confirm="Release this patient and move the bed to cleaning?"
                    />
                  </div>
                ) : (
                  "—"
                )}
              </Cell>
              <Cell>
                <div className="flex flex-wrap gap-2">
                  {(transitions[b.state] || []).map((state) => (
                    <Action
                      key={state}
                      op="bed"
                      values={{ bed: b.id, old: b.state, state }}
                      label={human(state)}
                    />
                  ))}
                </div>
              </Cell>
            </tr>
          );
        })}
      </Table>
      {!beds.length && <Empty>No beds in this zone.</Empty>}
    </Section>
  );
}
function AssignBed() {
  const { selection, visits = [], free, go } = useBoard();
  const beds = selection.bed
    ? free.filter((b) => b.id === selection.bed)
    : free;
  const candidates = visits.filter(
    (v) =>
      !v.bed && !v.decision && (!selection.visit || v.id === selection.visit),
  );
  return beds.length && candidates.length ? (
    <Section title="Confirm bed assignment">
      <div className="border-t border-slate-200 p-5">
        <Action
          op="allocate"
          label="Confirm bed assignment"
          after={() => go("Bed board")}
        >
          <Select
            label="Patient"
            name="visit"
            options={candidates.map((v) => ({
              value: v.id,
              label: `ED-${v.id} · ${human(v.skill)}`,
            }))}
          />
          <Select
            label="Bed"
            name="bed"
            options={beds.map((b) => ({ value: b.id, label: b.code }))}
          />
        </Action>
      </div>
    </Section>
  ) : (
    <Section title="Confirm bed assignment">
      <Empty>
        No eligible unassigned patients or available beds in this zone.
      </Empty>
    </Section>
  );
}
function Inbound() {
  const { alerts = [], u } = useBoard();
  return (
    <Section title="Inbound ambulances">
      <Table
        headers={[
          "Pre-alert",
          "ETA",
          "Provisional details",
          "Receiving zone",
          "Review",
        ]}
      >
        {alerts.map((a) => (
          <tr key={a.id}>
            <Cell>
              <strong>Pre-alert {a.id}</strong>
              <div className="text-sm text-slate-600">
                Reserved bed {a.code}
              </div>
            </Cell>
            <Cell>{time(a.eta_at)}</Cell>
            <Cell>
              Visit {a.visit_id}
              <div>{a.vitals_payload}</div>
            </Cell>
            <Cell>{u.name}</Cell>
            <Cell>
              <div className="grid gap-3">
                <Action
                  op="arrive"
                  values={{ alert: a.id }}
                  label="Confirm arrival"
                >
                  <Level />
                </Action>
                <Action
                  op="cancel"
                  values={{ alert: a.id }}
                  label="Cancel reservation"
                  confirm="Cancel this ambulance bed reservation?"
                />
              </div>
            </Cell>
          </tr>
        ))}
      </Table>
      {!alerts.length && <Empty>No inbound ambulances for this zone.</Empty>}
    </Section>
  );
}
function NewPreAlert() {
  const { free, go } = useBoard();
  return (
    <Section title="New ambulance pre-alert">
      <div className="border-t border-slate-200 p-5">
        {free.length ? (
          <Action
            op="reserve"
            label="Reserve bed"
            after={() => go("Ambulance pre-alerts")}
          >
            <Intake />
            <Input
              label="ETA (minutes)"
              name="eta"
              type="number"
              min={1}
              max={1440}
            />
            <Select
              label="Receiving bed"
              name="bed"
              options={free.map((b) => ({ value: b.id, label: b.code }))}
            />
          </Action>
        ) : (
          <Empty>No beds available for reservation.</Empty>
        )}
      </div>
    </Section>
  );
}
function Roster() {
  const { staff = [], shifts = [], u, can } = useBoard();
  return (
    <>
      <Section title="On-shift staff">
        <Table headers={["Staff member", "Role", "Skills", "Shift", "Zone"]}>
          {staff.map((s) => (
            <tr key={s.id}>
              <Cell>
                <strong>{s.full_name}</strong>
              </Cell>
              <Cell>{human(s.staff_type)}</Cell>
              <Cell>{s.skills || "—"}</Cell>
              <Cell>
                <Status value={s.duty ? "On duty" : "Off duty"} />
              </Cell>
              <Cell>{u.name}</Cell>
            </tr>
          ))}
        </Table>
        {!staff.length && <Empty>No staff in this zone.</Empty>}
      </Section>
      {can("shift") && (
        <Section title="Schedule shift">
          <div className="p-5">
            <Action op="shift" label="Schedule shift">
              <StaffList />
              <Input label="Start" type="datetime-local" name="start" />
              <Input label="End" type="datetime-local" name="end" />
            </Action>
          </div>
        </Section>
      )}
      <Section title="Shift schedule">
        <Table headers={["Staff member", "Start", "End", "Status", "Action"]}>
          {shifts.map((s) => (
            <tr key={s.id}>
              <Cell>{s.full_name}</Cell>
              <Cell>{new Date(s.shift_start).toLocaleString()}</Cell>
              <Cell>{new Date(s.shift_end).toLocaleString()}</Cell>
              <Cell>
                <Status value={s.status} />
              </Cell>
              <Cell>
                <div className="flex gap-2">
                  {(
                    {
                      SCHEDULED: ["ON_DUTY", "ABSENT"],
                      ON_DUTY: ["COMPLETED"],
                    }[s.status] || []
                  ).map((state) => (
                    <Action
                      key={state}
                      op="clock"
                      values={{ state, shift: s.id }}
                      label={human(state)}
                    />
                  ))}
                </div>
              </Cell>
            </tr>
          ))}
        </Table>
        {!shifts.length && <Empty>No shifts scheduled.</Empty>}
      </Section>
    </>
  );
}
function Capacity() {
  const { visits = [], beds, free, doctors, forecast = [], avg } = useBoard();
  const waiting = visits.filter((v) => !v.doc && !v.decision);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Summary
          label="Active visits"
          value={visits.length}
          icon="users"
          caption="Selected zones"
          tone="bg-blue-100 text-blue-800"
        />
        <Summary
          label="Available beds"
          value={`${free.length} / ${beds.length}`}
          icon="bed"
          caption="Across selected zones"
          tone="bg-emerald-100 text-emerald-900"
        />
        <Summary
          label="Doctors on shift"
          value={doctors.length}
          icon="users"
          caption="From staff roster"
          tone="bg-violet-100 text-violet-900"
        />
        <Summary
          label="Mean wait"
          value={avg == null ? "—" : `${avg} min`}
          icon="clock"
          caption="24h mean to doctor assignment"
          tone="bg-amber-100 text-amber-900"
        />
      </div>
      <Section title="Visits by confirmed acuity">
        <div className="grid gap-3 border-t border-slate-200 p-5">
          {[1, 2, 3, 4, 5, 0].map((i) => {
            const n = visits.filter((v) => (v.acuity || 0) === i).length;
            return (
              <div
                key={i}
                className="grid grid-cols-[136px_1fr_24px] items-center gap-2 text-sm"
              >
                <div>
                  <Acuity level={i} />
                </div>
                <div className="h-2 rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${dots[i]}`}
                    style={{
                      width: `${visits.length ? (n / visits.length) * 100 : 0}%`,
                    }}
                  />
                </div>
                <strong>{n}</strong>
              </div>
            );
          })}
        </div>
      </Section>
      <Section title="Arrival forecast">
        <Table headers={["Hour", "Average arrivals", "Weeks of history"]}>
          {forecast.map((f) => (
            <tr key={f.hour}>
              <Cell>{f.hour}</Cell>
              <Cell>{f.avg}</Cell>
              <Cell>{f.count}</Cell>
            </tr>
          ))}
        </Table>
        <p className="border-t border-slate-200 p-5 text-sm text-slate-700">
          {!forecast.length
            ? "More history needed for a forecast."
            : forecast.reduce((n, f) => n + f.avg, 0) > free.length
              ? "Expected arrivals exceed free beds."
              : "Next two full hours are within the free bed count."}{" "}
          {waiting.length} visits awaiting a doctor.{" "}
          {
            visits.filter((v) => v.bed && v.decision?.startsWith("ADMIT"))
              .length
          }{" "}
          boarders awaiting transfer.
        </p>
      </Section>
    </>
  );
}
function Transfers() {
  const { visits = [], go } = useBoard();
  const rows = visits.filter((v) => v.decision);
  return (
    <Section title="Disposition / transfer">
      <Table headers={["Patient", "Decision", "Destination", "Confirmation"]}>
        {rows.map((v) => (
          <tr key={v.id}>
            <Cell>{visitName(v)}</Cell>
            <Cell>{human(v.decision)}</Cell>
            <Cell>{v.destination}</Cell>
            <Cell>
              <Action
                op="confirm"
                values={{ visit: v.id, decision: v.decision }}
                label="Confirm disposition"
                confirm="Confirm disposition and release this patient?"
              />
            </Cell>
          </tr>
        ))}
      </Table>
      {!rows.length && (
        <Empty>
          No departures awaiting confirmation. Open a visit to record a
          disposition.
        </Empty>
      )}
      <div className="p-5">
        <button className={secondary} onClick={() => go("Priority queue")}>
          Open priority queue
        </button>
      </div>
    </Section>
  );
}
function Handover() {
  const { visits = [], summary, notes = [], u } = useBoard();
  return (
    <>
      <Section title="Active patients and tasks">
        <Table
          headers={[
            "Patient",
            "Zone",
            "Confirmed acuity",
            "Latest vitals",
            "Open task",
          ]}
        >
          {visits.map((v) => (
            <tr key={v.id}>
              <Cell>{visitName(v)}</Cell>
              <Cell>{u.name}</Cell>
              <Cell>
                <Acuity level={v.acuity} />
              </Cell>
              <Cell>{v.vitals || "Not recorded"}</Cell>
              <Cell>
                {v.decision
                  ? human(v.decision)
                  : !v.bed
                    ? "Assign bed"
                    : !v.doc
                      ? "Assign doctor"
                      : "Review ongoing plan"}
              </Cell>
            </tr>
          ))}
        </Table>
        {!visits.length && <Empty>No active patients to hand over.</Empty>}
      </Section>
      <Section title="Confirm shift handover">
        <div className="p-5">
          <Action op="handover" values={{ summary }} label="Confirm handover">
            <StaffList outgoing />
            <Note label="Pending tasks" name="tasks" required />
          </Action>
        </div>
      </Section>
      {notes.map((h) => (
        <Section
          key={h.id}
          title={`${h.sender} → ${h.receiver}`}
          aside={<Badge>{new Date(h.confirmed_at).toLocaleString()}</Badge>}
        >
          <pre className="whitespace-pre-wrap break-words border-t border-slate-200 p-5 text-sm text-slate-700">
            {h.snapshot}
          </pre>
        </Section>
      ))}
    </>
  );
}
function History() {
  const { logs = [] } = useBoard();
  return (
    <Section title="Activity log" aside={<Badge>Latest 100 events</Badge>}>
      <Table headers={["Actor", "Time", "Action", "Reason / details"]}>
        {logs.map((r) => (
          <tr key={r.id}>
            <Cell>{r.email}</Cell>
            <Cell>{new Date(r.occurred).toLocaleString()}</Cell>
            <Cell>{human(r.operation)}</Cell>
            <Cell>
              <span className="break-words">{r.details}</span>
            </Cell>
          </tr>
        ))}
      </Table>
      {!logs.length && <Empty>No recorded activity.</Empty>}
    </Section>
  );
}
export const Pages = {
  "Priority queue": Queue,
  "New arrival": NewArrival,
  "Patient details": Patient,
  "Bed board": Beds,
  "Confirm bed assignment": AssignBed,
  "Ambulance pre-alerts": Inbound,
  "New pre-alert": NewPreAlert,
  "Staff roster": Roster,
  "Capacity dashboard": Capacity,
  "Disposition / transfer": Transfers,
  "Shift handover": Handover,
  "Audit history": History,
};
