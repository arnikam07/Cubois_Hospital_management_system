import {
  core,
  check,
  skills,
  decisions,
  transitions,
} from "./resource-board.mjs";
export async function action(q, u, p) {
  const { op, token } = p;
  check(
    u.ops.includes(op) && op !== "override",
    "Role does not permit this action",
    403,
  );
  check(
    typeof token === "string" && /^[a-zA-Z0-9-]{16,64}$/.test(token),
    "Missing request ID",
    400,
  );
  const z = u.zone;
  // MySQL 5.5 serializes writes by zone. Read the latest state after the lock.
  await q("SELECT id FROM zones WHERE id=? FOR UPDATE", z);
  if (
    (await q("SELECT id FROM flow_log WHERE actor=? AND token=?", u.id, token))
      .length
  )
    return;
  const { visits, beds, staff, summary } = await core(q, u);
  function pick(list, id) {
    const r = list.find((x) => x.id === Number(id));
    check(r);
    return r;
  }
  function field(key, max = 100) {
    const s = p[key];
    check(
      typeof s === "string" && s.trim() && s.length <= max,
      "Check " + key,
      400,
    );
    return s.trim();
  }
  function level() {
    const l = Number(p.level);
    check([1, 2, 3, 4, 5].includes(l), "Confirm acuity level");
    return l;
  }
  async function change(b, state) {
    await q("UPDATE beds SET state=?,updated_at=NOW() WHERE id=?", state, b.id);
    await q(
      "INSERT INTO bed_events(bed_id,from_state,to_state,changed_by_user_id,changed_at) VALUES(?,?,?,?,NOW())",
      b.id,
      b.state,
      state,
      u.id,
    );
    b.state = state;
  }
  async function allocate(b, i) {
    check(b.state === "AVAILABLE", "Bed unavailable");
    await q(
      "INSERT INTO bed_assignments(bed_id,visit_id,assigned_by_user_id,assigned_at,bed_active,visit_active) VALUES(?,?,?,NOW(),1,1)",
      b.id,
      i,
      u.id,
    );
    await change(b, "OCCUPIED");
  }
  switch (op) {
    case "shift": {
      const s = pick(staff, p.staff);
      const dates = ["start", "end"].map((k) => {
        const x = field(k);
        check(
          /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(x) &&
            Number.isFinite(Date.parse(x)),
          "Check dates",
        );
        return x.replace("T", " ") + ":00";
      });
      const [a, b] = dates;
      check(
        a < b &&
          !(
            await q(
              "SELECT id FROM staff_shifts WHERE staff_id=? AND shift_start<? AND shift_end>? AND status IN ('ON_DUTY','SCHEDULED')",
              s.id,
              b,
              a,
            )
          ).length,
        "Invalid or overlapping shift",
      );
      await q(
        "INSERT INTO staff_shifts(staff_id,zone_id,shift_start,shift_end,status) VALUES(?,?,?,?,'SCHEDULED')",
        s.id,
        z,
        a,
        b,
      );
      break;
    }
    case "clock": {
      const [s] = await q(
        "SELECT * FROM staff_shifts WHERE zone_id=? AND id=?",
        z,
        Number(p.shift),
      );
      check(
        s &&
          { SCHEDULED: ["ON_DUTY", "ABSENT"], ON_DUTY: ["COMPLETED"] }[
            s.status
          ]?.includes(p.state),
      );
      if (p.state === "COMPLETED")
        check(!pick(staff, s.staff_id).cases, "Release cases first");
      await q("UPDATE staff_shifts SET status=? WHERE id=?", p.state, s.id);
      break;
    }
    case "handover": {
      const s = pick(staff, p.staff);
      check(s.id !== u.sid && p.summary === summary, "Review current handover");
      await q(
        "INSERT INTO handovers(zone_id,outgoing_staff_id,incoming_staff_id,snapshot,created_at,confirmed_at) VALUES(?,?,?,?,NOW(),NOW())",
        z,
        u.sid,
        s.id,
        summary + "\n" + field("tasks", 500),
      );
      break;
    }
    case "bed": {
      const b = pick(beds, p.bed);
      check(b.state === p.old && transitions[b.state]?.includes(p.state));
      await change(b, p.state);
      break;
    }
    case "simulate":
    case "reserve": {
      check(skills.includes(p.skill));
      const reserve = op === "reserve";
      const r = await q(
        "INSERT INTO visits(zone_id,skill,vitals,status,acuity,arrived) VALUES(?,?,?,?,?,IF(?=1,NULL,NOW()))",
        z,
        p.skill,
        field("vitals", 500),
        reserve ? "EXPECTED" : "OPEN",
        reserve ? null : level(),
        Number(reserve),
      );
      if (reserve) {
        const b = pick(beds, p.bed),
          eta = Number(p.eta);
        check(
          b.state === "AVAILABLE" &&
            Number.isInteger(eta) &&
            eta > 0 &&
            eta <= 1440,
        );
        await q(
          "INSERT INTO ambulance_prealerts(visit_id,reserved_bed_id,eta_at,status,vitals_payload,received_at) VALUES(?,?,NOW()+INTERVAL ? MINUTE,'PENDING',?,NOW())",
          r.insertId,
          b.id,
          eta,
          p.vitals,
        );
        await change(b, "RESERVED");
      }
      break;
    }
    case "arrive":
    case "cancel": {
      const [a] = await q(
        "SELECT * FROM ambulance_prealerts WHERE id=? AND status='PENDING'",
        Number(p.alert),
      );
      check(a);
      const b = pick(beds, a.reserved_bed_id);
      check(b.state === "RESERVED");
      await change(b, "AVAILABLE");
      if (op === "arrive") {
        await q(
          "UPDATE visits SET acuity=?,status='OPEN',arrived=NOW() WHERE id=? AND zone_id=?",
          level(),
          a.visit_id,
          z,
        );
        await allocate(b, a.visit_id);
      } else
        await q(
          "UPDATE visits SET status='CANCELLED' WHERE id=? AND zone_id=?",
          a.visit_id,
          z,
        );
      await q(
        "UPDATE ambulance_prealerts SET status=? WHERE id=?",
        op === "arrive" ? "ARRIVED" : "CANCELLED",
        a.id,
      );
      break;
    }
    case "release_patient": {
      const v = pick(visits, p.visit);
      check(v.bid && !v.decision, "Complete the disposition before release");
      const b = pick(beds, v.bid);
      check(b.state === "OCCUPIED", "Bed is no longer occupied");
      await q(
        "INSERT INTO dispositions(visit_id,decision,destination,decided_by_user_id,decided_at,confirmed_at) VALUES(?,?,?,?,NOW(),NOW())",
        v.id,
        "DISCHARGE",
        "Manual bed release",
        u.id,
      );
      await change(b, "CLEANING");
      await q(
        "UPDATE bed_assignments SET released_at=NOW(),bed_active=NULL,visit_active=NULL WHERE visit_id=? AND visit_active=1",
        v.id,
      );
      await q(
        "UPDATE clinician_assignments SET released_at=NOW(),visit_active=NULL WHERE visit_id=? AND visit_active=1",
        v.id,
      );
      await q(
        "UPDATE visits SET status='CLOSED' WHERE id=? AND zone_id=?",
        v.id,
        z,
      );
      break;
    }
    default: {
      const v = pick(visits, p.visit);
      if (op !== "confirm") check(!v.decision);
      if (op === "allocate") {
        check(!v.bid);
        await allocate(pick(beds, p.bed), v.id);
      } else if (op === "doctor") {
        const s = pick(staff, p.staff);
        check(!v.doc && s.duty && s.staff_type === "DOCTOR");
        if (!s.skills.split(",").includes(v.skill))
          check(
            u.ops.includes("override") && field("reason", 300),
            "Skill mismatch requires supervisor override",
          );
        await q(
          "INSERT INTO clinician_assignments(staff_id,visit_id,assigned_by_user_id,assigned_at,visit_active) VALUES(?,?,?,NOW(),1)",
          s.id,
          v.id,
          u.id,
        );
      } else if (op === "decide") {
        check(v.doc === u.sid && decisions.includes(p.decision));
        await q(
          "INSERT INTO dispositions(visit_id,decision,destination,decided_by_user_id,decided_at) VALUES(?,?,?,?,NOW())",
          v.id,
          p.decision,
          field("destination"),
          u.id,
        );
      } else {
        if (op === "confirm") {
          check(v.decision && v.decision === p.decision);
          await q(
            "UPDATE dispositions SET confirmed_at=NOW() WHERE visit_id=? AND confirmed_at IS NULL",
            v.id,
          );
          if (v.bid) {
            await change(pick(beds, v.bid), "CLEANING");
            await q(
              "UPDATE bed_assignments SET released_at=NOW(),bed_active=NULL,visit_active=NULL WHERE visit_id=? AND visit_active=1",
              v.id,
            );
          }
          await q(
            "UPDATE visits SET status='CLOSED' WHERE id=? AND zone_id=?",
            v.id,
            z,
          );
        } else check(op === "release" && v.doc && v.doc === Number(p.staff));
        await q(
          "UPDATE clinician_assignments SET released_at=NOW(),visit_active=NULL WHERE visit_id=? AND visit_active=1",
          v.id,
        );
      }
    }
  }
  const details = Object.fromEntries(
    Object.entries(p).filter(([k]) =>
      [
        "visit",
        "staff",
        "bed",
        "state",
        "reason",
        "decision",
        "alert",
        "shift",
        "skill",
        "level",
        "eta",
      ].includes(k),
    ),
  );
  await q(
    "INSERT INTO flow_log(zone_id,actor,occurred,operation,details,token) VALUES(?,?,NOW(),?,?,?)",
    z,
    u.id,
    op,
    JSON.stringify(details),
    token,
  );
}
