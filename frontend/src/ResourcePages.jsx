import React, { createContext, useContext } from "react";
export const Context = createContext(null);
const useBoard = () => useContext(Context);
function Action({ op, values = {}, children, label }) {
  const { busy, send, can } = useBoard();
  if (!can(op)) return null;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        if (
          op === "release_patient" &&
          !window.confirm("Release this patient and move the bed to cleaning?")
        )
          return;
        if (
          await send({
            ...Object.fromEntries(new FormData(f)),
            ...values,
            op,
            token: crypto.randomUUID(),
          })
        )
          f.reset();
      }}
    >
      {children}
      <button disabled={busy}>{label}</button>
    </form>
  );
}
function Select({ name, items, placeholder }) {
  return (
    <select name={name} aria-label={name} required>
      {placeholder && <option value="">{placeholder}</option>}
      {items.map((i) => (
        <option key={i.id ?? i} value={i.id ?? i}>
          {i.label ?? i}
        </option>
      ))}
    </select>
  );
}
const Level = () => (
  <Select name="level" items={[1, 2, 3, 4, 5]} placeholder="Confirmed level" />
);
function Intake() {
  const { skills } = useBoard();
  return (
    <>
      <Select name="skill" items={skills} />
      <input
        name="vitals"
        placeholder="Simulated vitals"
        required
        maxLength={500}
      />
    </>
  );
}
function BedList() {
  const { free } = useBoard();
  return (
    <Select name="bed" items={free.map((b) => ({ id: b.id, label: b.code }))} />
  );
}
function StaffList({ outgoing }) {
  const { staff, u } = useBoard();
  return (
    <Select
      name="staff"
      placeholder="Select staff"
      items={staff
        .filter((s) => !outgoing || s.id !== u.sid)
        .map((s) => ({ id: s.id, label: s.full_name }))}
    />
  );
}
function Overview() {
  const { visits, free, beds, doctors, forecast, avg, alerts } = useBoard();
  const waiting = visits.filter((v) => !v.doc && !v.decision);
  const next = visits.find((v) => !v.bed && !v.decision);
  const boarders = visits.filter(
    (v) => v.bed && v.decision?.startsWith("ADMIT"),
  ).length;
  const cards = [
    ["Waiting", waiting.length, "Without a doctor"],
    ["Free beds", free.length, "Of " + beds.length + " beds"],
    ["Doctors", doctors.length, "On duty"],
    [
      "Door to doctor",
      avg == null ? "—" : avg + " min",
      "24h mean to assignment",
    ],
    ["Boarders", boarders, "Awaiting transfer"],
  ];
  return (
    <>
      <div className="grid">
        {cards.map(([title, n, text]) => (
          <section key={title}>
            <small>{title}</small>
            <b className="num">{n}</b>
            {text}
          </section>
        ))}
      </div>
      <div className="pair">
        <section>
          <h2>Waiting by acuity</h2>
          {[1, 2, 3, 4, 5].map((l) => {
            const n = waiting.filter((v) => v.acuity === l).length;
            return (
              <div className="row" key={l}>
                <span className={"l l" + l}>L{l}</span>
                <div className="track">
                  <div
                    className={"l" + l}
                    style={{
                      width: (100 * n) / Math.max(1, waiting.length) + "%",
                    }}
                  />
                </div>
                <b>{n}</b>
              </div>
            );
          })}
        </section>
        <section>
          <h2>Arrival forecast</h2>
          {forecast.map((f) => (
            <div className="row" key={f.hour}>
              {f.hour}
              <b>{f.avg} arrivals</b>
              {f.count} wk avg
            </div>
          ))}
          <p className="notice">
            {!forecast.length
              ? "More history needed"
              : forecast.reduce((a, b) => a + b.avg, 0) > free.length
                ? "⚠ Expected arrivals exceed free beds"
                : "Next two full hours · within free bed count"}
          </p>
          {alerts.length} ambulance alerts
        </section>
      </div>
      <section>
        <h2>Suggested assignments</h2>
        {next && free.length > 0 && (
          <div className="row">
            Bed {free[0].code} → #{next.id} · L{next.acuity}
            <Action
              op="allocate"
              values={{ visit: next.id, bed: free[0].id }}
              label="Confirm bed"
            />
          </div>
        )}
        {!doctors.length && "No doctors on duty. Check Roster."}
        {doctors.map((s) => {
          const v = waiting.find((v) => s.skills.split(",").includes(v.skill));
          return (
            <div key={s.id} className="row">
              {s.full_name}
              {v ? (
                <>
                  <b>
                    #{v.id} · L{v.acuity} · {v.skill}
                  </b>
                  <Action
                    op="doctor"
                    values={{ visit: v.id, staff: s.id }}
                    label="Confirm doctor"
                  />
                </>
              ) : (
                "No match"
              )}
            </div>
          );
        })}
      </section>
    </>
  );
}
function Queue() {
  const { u, visits, free, can, doctors, decisions } = useBoard();
  return (
    <>
      {can("simulate") && (
        <section>
          <h2>Simulate arrival</h2>
          <Action op="simulate" label="Add visit">
            <Level />
            <Intake />
          </Action>
        </section>
      )}
      {!visits.length && "No active visits"}
      {visits.map((v) => (
        <section key={v.id}>
          <header>
            <h2>
              <span className={"l l" + v.acuity}>L{v.acuity}</span>　#{v.id} ·{" "}
              {v.skill}
            </h2>
            {v.mins} min since arrival
          </header>
          <p>{v.vitals}</p>
          <b>
            {v.bed || "Needs bed"}　 /　 {v.doctor || "Needs doctor"}　
            {v.decision}
          </b>
          {!v.decision && (
            <>
              {!v.bed && free.length > 0 && (
                <Action
                  op="allocate"
                  values={{ visit: v.id }}
                  label="Assign bed"
                >
                  <BedList />
                </Action>
              )}
              {v.doc ? (
                <Action
                  op="release"
                  values={{ visit: v.id, staff: v.doc }}
                  label="Release doctor"
                />
              ) : (
                <Action
                  op="doctor"
                  values={{ visit: v.id }}
                  label="Assign doctor"
                >
                  <Select
                    name="staff"
                    placeholder="Choose doctor"
                    items={doctors
                      .filter(
                        (s) => can("override") || s.skills.includes(v.skill),
                      )
                      .map((s) => ({
                        id: s.id,
                        label:
                          s.full_name +
                          " · " +
                          s.cases +
                          " cases" +
                          (s.skills.includes(v.skill) ? "" : " · Override"),
                      }))}
                  />
                  {can("override") && (
                    <input name="reason" placeholder="Skill override reason" />
                  )}
                </Action>
              )}
              {v.doc === u.sid && (
                <Action
                  op="decide"
                  values={{ visit: v.id }}
                  label="Record decision"
                >
                  <Select
                    name="decision"
                    items={decisions}
                    placeholder="Disposition"
                  />
                  <input
                    name="destination"
                    placeholder="Destination"
                    required
                  />
                </Action>
              )}
            </>
          )}
        </section>
      ))}
    </>
  );
}
function Beds() {
  const { beds, visits, transitions } = useBoard();
  return (
    <div className="grid beds">
      {beds.map((b) => (
        <section key={b.id}>
          <small className={b.state}>● {b.state}</small>
          <h2>{b.code}</h2>
          {visits
            .filter((v) => v.bid === b.id)
            .map((v) => (
              <div key={v.id}>
                <b>
                  Visit #{v.id} · L{v.acuity}
                </b>
                {v.decision ? (
                  <Action
                    op="confirm"
                    values={{ visit: v.id, decision: v.decision }}
                    label="Release patient"
                  />
                ) : (
                  <Action
                    op="release_patient"
                    values={{ visit: v.id }}
                    label="Unoccupy bed"
                  />
                )}
              </div>
            ))}
          <div className="actions">
            {transitions[b.state]?.map((state) => (
              <Action
                key={state}
                op="bed"
                values={{ bed: b.id, old: b.state, state }}
                label={state.toLowerCase()}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
function Inbound() {
  const { can, free, alerts = [] } = useBoard();
  return (
    <>
      {can("reserve") && (
        <section>
          <h2>New ambulance pre-alert</h2>
          {free.length ? (
            <Action op="reserve" label="Reserve bed">
              <Intake />
              <input
                name="eta"
                type="number"
                min="1"
                max="1440"
                placeholder="ETA minutes"
                required
              />
              <BedList />
            </Action>
          ) : (
            "No beds available"
          )}
        </section>
      )}
      {alerts.map((a) => (
        <section key={a.id}>
          <h2>
            {a.code} · ETA {a.eta_at}
          </h2>
          Visit #{a.visit_id} · {a.vitals_payload}
          <Action op="arrive" values={{ alert: a.id }} label="Confirm arrival">
            <Level />
          </Action>
          <Action
            op="cancel"
            values={{ alert: a.id }}
            label="Cancel reservation"
          />
        </section>
      ))}
    </>
  );
}
function Roster() {
  const { can, staff, shifts } = useBoard();
  return (
    <>
      {can("shift") && (
        <section>
          <h2>Schedule shift</h2>
          <Action op="shift" label="Schedule">
            <StaffList />
            <label>
              Start
              <input type="datetime-local" required name="start" />
            </label>
            <label>
              End
              <input type="datetime-local" required name="end" />
            </label>
          </Action>
        </section>
      )}
      <section>
        <h2>Team</h2>
        {staff.map((s) => (
          <div className="row" key={s.id}>
            <b>{s.full_name}</b>
            {s.staff_type} · {s.skills}
            <span>{s.duty ? "On duty" : "Off duty"}</span>
          </div>
        ))}
      </section>
      <section>
        <h2>Shifts</h2>
        {shifts.map((s) => (
          <div className="row" key={s.id}>
            {s.full_name} · {s.shift_start} → {s.shift_end} · {s.status}
            {{ SCHEDULED: ["ON_DUTY", "ABSENT"], ON_DUTY: ["COMPLETED"] }[
              s.status
            ]?.map((state) => (
              <Action
                key={state}
                op="clock"
                values={{ state, shift: s.id }}
                label={state.replace("_", " ")}
              />
            ))}
          </div>
        ))}
      </section>
    </>
  );
}
function Transfers() {
  const rows = useBoard().visits.filter((v) => v.decision);
  return rows.length ? (
    rows.map((v) => (
      <section key={v.id}>
        <h2>
          #{v.id} · {v.decision}
        </h2>
        {v.bed || "No bed"} → {v.destination}
        <Action
          op="confirm"
          values={{ visit: v.id, decision: v.decision }}
          label="Release patient & start cleaning"
        />
      </section>
    ))
  ) : (
    <section>No departures awaiting confirmation.</section>
  );
}
function Handover() {
  const { summary, notes, u } = useBoard();
  return (
    <>
      <section>
        <h2>Outgoing shift · {u.full_name}</h2>
        <pre>{summary}</pre>
        <Action op="handover" values={{ summary }} label="Confirm handover">
          <label>
            Incoming staff
            <StaffList outgoing />
          </label>
          <input name="tasks" placeholder="Pending tasks" required />
        </Action>
      </section>
      {notes.map((h) => (
        <section key={h.id}>
          {h.confirmed_at} · {h.sender} → {h.receiver}
          <pre>{h.snapshot}</pre>
        </section>
      ))}
    </>
  );
}
function History() {
  return (
    <section>
      <h2>Latest 100 events</h2>
      {useBoard().logs.map((r) => (
        <div key={r.id} className="row">
          {r.occurred} · {r.email}
          <b>{r.operation}</b>
          {r.details}
        </div>
      ))}
    </section>
  );
}
export const Pages = {
  Overview,
  Queue,
  Beds,
  Inbound,
  Roster,
  Transfers,
  Handover,
  History,
};
