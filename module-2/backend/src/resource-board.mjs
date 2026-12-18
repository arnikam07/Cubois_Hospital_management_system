const queueSQL = `SELECT v.*,TIMESTAMPDIFF(MINUTE,arrived,NOW()) mins,b.code bed,b.id bid,s.full_name doctor,c.staff_id doc,d.decision,d.destination
 FROM visits v LEFT JOIN bed_assignments a ON a.visit_id=v.id AND a.bed_active=1
 LEFT JOIN beds b ON a.bed_id=b.id
 LEFT JOIN clinician_assignments c ON c.visit_id=v.id AND c.visit_active=1
 LEFT JOIN staff s ON s.id=c.staff_id LEFT JOIN dispositions d ON d.visit_id=v.id AND d.confirmed_at IS NULL
 WHERE v.zone_id=? AND v.status='OPEN' ORDER BY acuity,arrived,v.id`;
const rosterSQL = `SELECT s.*, (SELECT GROUP_CONCAT(skill) FROM staff_skills WHERE staff_id=s.id) skills,
 EXISTS(SELECT 1 FROM staff_shifts WHERE staff_id=s.id AND zone_id=s.zone_id AND status='ON_DUTY' AND NOW()>=shift_start AND NOW()<shift_end) duty,
 (SELECT COUNT(*) FROM clinician_assignments WHERE staff_id=s.id AND visit_active=1) cases
 FROM staff s JOIN users u ON s.user_id=u.id WHERE s.zone_id=? AND u.is_active=1 ORDER BY cases,s.id`;
export const skills = ["GENERAL", "CARDIAC", "TRAUMA", "PAEDIATRICS"];
export const decisions = [
  "ADMIT_WARD",
  "ADMIT_ICU",
  "TRANSFER_OUT",
  "DISCHARGE",
  "LEFT_WITHOUT_BEING_SEEN",
];
export const transitions = {
  AVAILABLE: ["CLEANING", "BLOCKED"],
  CLEANING: ["AVAILABLE", "BLOCKED"],
  BLOCKED: ["AVAILABLE", "CLEANING"],
};
export function check(
  condition,
  message = "Record changed. Refresh and review.",
  status = 409,
) {
  if (!condition) throw Object.assign(Error(message), { status });
}
export async function identity(q, id) {
  const [u] = await q(
    "SELECT u.id,u.role,s.id sid,s.staff_type,s.full_name,z.name,z.id zone FROM users u JOIN staff s ON u.id=s.user_id JOIN zones z ON z.id=s.zone_id WHERE u.id=? AND u.is_active=1 AND z.is_active=1",
    id || 0,
  );
  check(u, "Please sign in", 401);
  const supervisor = ["ADMIN", "CHARGE_NURSE"].includes(u.role);
  const ops = ["handover"];
  if (supervisor) ops.push("shift", "clock", "simulate", "override");
  if (supervisor || u.role === "COORDINATOR")
    ops.push(
      "allocate",
      "doctor",
      "release",
      "release_patient",
      "confirm",
      "bed",
      "reserve",
      "cancel",
    );
  if (supervisor || u.role === "TRIAGE_NURSE") ops.push("arrive");
  if (u.role === "DOCTOR") ops.push("decide");
  u.pages = [
    "Overview",
    "Queue",
    "Beds",
    "Inbound",
    "Roster",
    "Transfers",
    "Handover",
  ];
  if (supervisor) u.pages.push("History");
  u.ops = ops;
  if (u.staff_type === "PARAMEDIC") {
    u.pages = ["Inbound"];
    u.ops = ["reserve"];
  }
  return u;
}
export async function core(q, u) {
  const z = u.zone;
  const visits = await q(queueSQL, z);
  const staff = await q(rosterSQL, z);
  const beds = await q("SELECT * FROM beds WHERE zone_id=? ORDER BY code", z);
  const summary =
    visits
      .map((v) =>
        [
          "#" + v.id,
          "L" + v.acuity,
          v.bed || "Needs bed",
          v.doctor || "Needs doctor",
          v.decision || "Review",
          v.vitals,
        ].join(" · "),
      )
      .join("\n") || "No active visits";
  return { visits, staff, beds, summary };
}
export async function board(q, u, page) {
  const z = u.zone;
  if (!page) page = u.pages[0];
  check(u.pages.includes(page), "Restricted page", 403);
  const data = { u, page, skills, decisions, transitions };
  if (u.staff_type === "PARAMEDIC") {
    data.beds = await q(
      "SELECT id,code,state FROM beds WHERE zone_id=? AND state='AVAILABLE'",
      z,
    );
  } else {
    Object.assign(data, await core(q, u));
    data.alerts = await q(
      "SELECT a.*,b.code FROM ambulance_prealerts a JOIN beds b ON a.reserved_bed_id=b.id WHERE b.zone_id=? AND a.status='PENDING' ORDER BY eta_at",
      z,
    );
    if (page === "Overview") {
      data.avg = (
        await q(
          "SELECT ROUND(AVG(TIMESTAMPDIFF(MINUTE,v.arrived,x.first_at))) n FROM visits v JOIN (SELECT visit_id,MIN(assigned_at) first_at FROM clinician_assignments GROUP BY visit_id) x ON x.visit_id=v.id WHERE zone_id=? AND arrived>=NOW()-INTERVAL 24 HOUR",
          z,
        )
      )[0].n;
      data.forecast = await forecast(q, z);
    }
    if (page === "Roster")
      data.shifts = await q(
        "SELECT a.*,s.full_name FROM staff_shifts a JOIN staff s ON s.id=a.staff_id WHERE a.zone_id=? ORDER BY shift_start DESC",
        z,
      );
    if (page === "Handover")
      data.notes = await q(
        "SELECT h.*,a.full_name sender,b.full_name receiver FROM handovers h JOIN staff a ON h.outgoing_staff_id=a.id JOIN staff b ON h.incoming_staff_id=b.id WHERE h.zone_id=? ORDER BY h.id DESC LIMIT 20",
        z,
      );
    if (page === "History")
      data.logs = await q(
        "SELECT f.*,u.email FROM flow_log f JOIN users u ON f.actor=u.id WHERE zone_id=? ORDER BY f.id DESC LIMIT 100",
        z,
      );
  }
  await q(
    "INSERT INTO flow_log(zone_id,actor,occurred,operation,details) VALUES(?,?,NOW(),'view',?)",
    z,
    u.id,
    page,
  );
  return data;
}
async function forecast(q, z) {
  const rows = [];
  for (const h of [1, 2]) {
    const [t] = await q(
      "SELECT DATE_FORMAT(NOW()+INTERVAL ? HOUR,'%Y-%m-%d %H:00:00') hourStart",
      h,
    );
    const [time] = await q(
      "SELECT WEEKDAY(?) dayno,HOUR(?) hr",
      t.hourStart,
      t.hourStart,
    );
    let count = 0,
      total = 0;
    for (let w = 1; w <= 4; w++) {
      const [r] = await q(
        "SELECT MIN(arrived)<=? - INTERVAL ? WEEK covered,SUM(arrived>=? - INTERVAL ? WEEK AND arrived<? - INTERVAL ? WEEK + INTERVAL 1 HOUR) n FROM visits WHERE zone_id=?",
        t.hourStart,
        w,
        t.hourStart,
        w,
        t.hourStart,
        w,
        z,
      );
      if (r.covered) {
        count++;
        total += Number(r.n);
      }
    }
    if (count) {
      const avg = Number((total / count).toFixed(2));
      await q(
        "REPLACE INTO hourly_arrival_stats VALUES(?,?,?,?,?)",
        z,
        time.dayno,
        time.hr,
        avg,
        count,
      );
      rows.push({ hour: t.hourStart.slice(11, 16), avg, count });
    }
  }
  return rows;
}
