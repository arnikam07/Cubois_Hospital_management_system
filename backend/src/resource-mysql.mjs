import mysql from "mysql2/promise";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import dotenv from "dotenv";
dotenv.config({ path: new URL("../.env.resources", import.meta.url), quiet: true });
const env = process.env;
export const database = env.DB_NAME || "relay_node_demo";
const options = {
  host: env.DB_HOST || "127.0.0.1",
  port: Number(env.DB_PORT || 3306),
  socketPath: env.DB_SOCKET,
  user: env.DB_USER || "root",
  password: env.DB_PASSWORD || "",
  charset: "UTF8_GENERAL_CI",
  dateStrings: true,
};
const pool = mysql.createPool({ ...options, database, connectionLimit: 8 });
export async function transaction(fn) {
  const c = await pool.getConnection();
  const q = async (sql, ...args) => (await c.execute(sql, args))[0];
  try {
    await c.query("SET SESSION sql_mode='STRICT_ALL_TABLES'");
    await c.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await c.beginTransaction();
    const result = await fn(q);
    await c.commit();
    return result;
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}
export function verify(password, hash) {
  const [salt, key] = hash.split(":");
  return (
    !!key &&
    key.length === 128 &&
    timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(key, "hex"))
  );
}
export async function install() {
  if (!/^[a-zA-Z0-9_]+$/.test(database)) throw Error("Invalid DB_NAME");
  const c = await mysql.createConnection(options);
  try {
    console.log(
      "MySQL",
      (await c.query("SELECT VERSION() v"))[0][0].v,
      database,
    );
    await c.query(
      "CREATE DATABASE IF NOT EXISTS `" + database + "` CHARACTER SET utf8",
    );
    await c.query("USE `" + database + "`");
    if ((await c.query("SHOW TABLES"))[0].length) {
      if (
        !(await c.query("SHOW TABLES LIKE 'flow_log'"))[0].length ||
        !(
          await c.query(
            "SELECT id FROM users WHERE email='admin@demo.test' AND password_hash LIKE '%:%'",
          )
        )[0].length
      )
        throw Error("Choose a fresh empty DB_NAME for the Node demo");
      return;
    }
    // Only the isolated demo loads the mock Module 1 visit table.
    const files = [
      "../db/migrations/V1__base_reference.sql",
      "../tests/fixtures/demo-visits.sql",
      "../db/migrations/V3__resource_flow.sql",
      "../db/migrations/V4__audit.sql",
    ];
    for (const file of files) {
      for (const sql of fs
        .readFileSync(new URL(file, import.meta.url), "utf8")
        .replace(/--.*/g, "")
        .split(";"))
        if (sql.trim()) await c.query(sql);
    }
    await transaction(seed);
  } finally {
    await c.end();
  }
}
const team = [
  ["admin", "ADMIN", "Sam Lee", "NURSE"],
  ["desk", "COORDINATOR", "Asha Rao", "NURSE"],
  ["charge", "CHARGE_NURSE", "Nia Shah", "NURSE"],
  ["nurse", "TRIAGE_NURSE", "Noor Ali", "NURSE", "TRAUMA"],
  ["doctor", "DOCTOR", "Dr Mira Roy", "DOCTOR", "CARDIAC"],
  ["doctor2", "DOCTOR", "Dr Dev Sen", "DOCTOR", "TRAUMA"],
  ["doctor3", "DOCTOR", "Dr Ana Das", "DOCTOR", "PAEDIATRICS"],
  ["medic", "COORDINATOR", "Jay Paul", "PARAMEDIC"],
];
async function seed(q) {
  for (const [code, name] of [
    ["A", "Acute care"],
    ["B", "Short stay"],
  ]) {
    const z = (await q("INSERT INTO zones(code,name) VALUES(?,?)", code, name))
      .insertId;
    for (const [login, role, who, type, skill] of team) {
      const salt = randomBytes(16).toString("hex");
      const hash =
        salt + ":" + scryptSync("FlowDemo!55", salt, 64).toString("hex");
      const u = (
        await q(
          "INSERT INTO users(email,password_hash,role,created_at) VALUES(?,?,?,NOW())",
          login + (code === "B" ? "2b" : "") + "@demo.test",
          hash,
          role,
        )
      ).insertId;
      const s = (
        await q(
          "INSERT INTO staff(user_id,full_name,staff_type,zone_id) VALUES(?,?,?,?)",
          u,
          who,
          type,
          z,
        )
      ).insertId;
      await q("INSERT INTO staff_skills VALUES(?,'GENERAL')", s);
      if (skill) await q("INSERT INTO staff_skills VALUES(?,?)", s, skill);
      if (!["admin", "desk"].includes(login))
        await q(
          "INSERT INTO staff_shifts(staff_id,zone_id,shift_start,shift_end,status) VALUES(?,?,NOW()-INTERVAL 1 HOUR,NOW()+INTERVAL 11 HOUR,'ON_DUTY')",
          s,
          z,
        );
    }
    for (let i = 1; i <= 12; i++)
      await q(
        "INSERT INTO beds(zone_id,code,state,updated_at) VALUES(?,?,?,NOW())",
        z,
        code + "-" + String(i).padStart(2, "0"),
        i === 11 ? "CLEANING" : i === 12 ? "BLOCKED" : "AVAILABLE",
      );
    for (let i = 1; i <= 168; i++)
      await q(
        "INSERT INTO visits(zone_id,skill,vitals,status,arrived,acuity) VALUES(?,'GENERAL','','CLOSED',NOW()-INTERVAL ? HOUR,4)",
        z,
        i,
      );
    for (const [i, l] of [3, 2, 4, 3, 5, 2].entries())
      await q(
        "INSERT INTO visits(zone_id,skill,vitals,status,arrived,acuity) VALUES(?,?,'HR 84 · BP 118/76 · SpO2 98%','OPEN',NOW()-INTERVAL ? MINUTE,?)",
        z,
        ["GENERAL", "CARDIAC", "TRAUMA", "PAEDIATRICS"][i % 4],
        4 + i * 6,
        l,
      );
  }
}
