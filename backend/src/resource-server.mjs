import express from "express";
import session from "express-session";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { install, transaction, verify } from "./resource-mysql.mjs";
import { check } from "./resource-board.mjs";
import { registerResourceRoutes } from "./resource-routes.mjs";
import bcrypt from "bcryptjs";
import { resourceRoles, registrationOptions, registerUser } from "./registration.mjs";
await install();
const app = express();
app.use(express.json({ limit: "64kb" }));
app.use(
  "/api",
  session({
    name: "relay.sid",
    secret: randomBytes(32).toString("hex"),
    saveUninitialized: false,
    resave: false,
    cookie: { httpOnly: true, sameSite: "strict", maxAge: 8 * 3600000 },
  }),
);
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method === "POST")
    check(
      req.is("application/json") && req.get("X-Relay") === "1",
      "Invalid request",
      403,
    );
  next();
});
app.get("/api/resources/signup-options", async (req, res) => {
  res.json(await transaction(q => registrationOptions(q, resourceRoles)));
});
app.post("/api/resources/signup", async (req, res) => {
  res.status(201).json(await transaction(q => registerUser(q, req.body, resourceRoles, password => bcrypt.hash(password, 12))));
});
app.post("/api/resources/login", async (req, res) => {
  const { email, password } = req.body;
  check(
    typeof email === "string" && typeof password === "string",
    "Enter credentials",
    400,
  );
  const [u] = await transaction((q) =>
    q(
      "SELECT id,password_hash FROM users WHERE email=? AND is_active=1",
      email.trim(),
    ),
  );
  check(
    u && (u.password_hash.startsWith('$2') ? await bcrypt.compare(password, u.password_hash) : verify(password, u.password_hash)),
    "Check email and password",
    401,
  );
  await new Promise((resolve, reject) =>
    req.session.regenerate((err) => (err ? reject(err) : resolve())),
  );
  req.session.uid = u.id;
  res.json({ ok: true });
});
app.post("/api/resources/logout", (req, res) =>
  req.session.destroy(() => res.json({ ok: true })),
);
registerResourceRoutes(app, transaction);
app.use(
  express.static(
    fileURLToPath(new URL("../../frontend/resources/dist/", import.meta.url)),
  ),
);
app.use((err, req, res, next) => {
  if (err.code === "ER_DUP_ENTRY")
    return res
      .status(409)
      .json({ error: "Already assigned. Refresh and review." });
  if (!err.status) console.error(err.message);
  res.status(err.status || 500).json({
    error: err.status
      ? err.message
      : "Database request failed. Check the server log.",
  });
});
const port = Number(process.env.PORT || 5050);
app.listen(port, "127.0.0.1", () =>
  console.log("Relay ED http://127.0.0.1:" + port),
);
