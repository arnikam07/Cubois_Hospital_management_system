Historical standalone integration notes (paths below refer to the original module-2 branch). For the current layout and commands see [Resource flow](./resource-flow.md).

# GitHub integration guide | Hospital Management System

This folder is a working standalone Module 2 project. The supplied Module 1 directory tree identifies common paths. Its code, authentication protocol and visit schema have not been supplied. Test integration in a branch with a new database.

## 1. Start from the team's branch

Clone the shared repository and create a branch from the latest agreed base, for example `git switch -c feature/module-2`. Copy the selected paths below into the existing repository root. Avoid nesting another Hospital Management System folder inside it.

| Module 2 owns | Purpose |
|---|---|
| backend/src/resource-board.mjs | Queue, role checks, zone filters and reporting |
| backend/src/resource-engine.mjs | Bed, clinician, shift, handover and visit operations |
| backend/src/resource-routes.mjs | Namespaced Express endpoints |
| frontend/src/ResourceApp.jsx and ResourcePages.jsx | Importable React screen and its components |
| frontend/css/resource-flow.css | Styles scoped to .resource-flow |
| backend/db/migrations/V1__base_reference.sql | Shared reference tables. Compare any existing V1 first. |
| backend/db/migrations/V3__resource_flow.sql and V4__audit.sql | Resource tables and action log. Agree on unused version numbers before applying. |
| backend/tests/resources.test.mjs and resource-test-store.mjs | Tests for the standalone HTTP and session contract |

Keep Module 1's engine.mjs, triage tests and V2__triage.sql. The file backend/tests/fixtures/demo-visits.sql is only for running this standalone demo. Never run it alongside the real V2. Keep one copy of the project plan PDF.

## 2. Combine the shared entry points

- Keep one backend/src/server.mjs and mysql.mjs. The included files start the standalone demo and seed fictional data. Do not run this installer against the shared database. Use the team's migration process and one authentication system.
- For an Express 5 host, import `registerResourceRoutes` from `./resource-routes.mjs` and call `registerResourceRoutes(app, transaction)` after JSON parsing, session middleware and request protection, before catch-all routes. For a plain Node HTTP host, adapt these handlers to its router. The module expects a trusted numeric req.session.uid linked to users.id and staff.user_id. Match the team's session model and handle errors as JSON with an error field.
- Register GET /api/resources/board and POST /api/resources/action once. ResourceApp uses POST /api/resources/login and /logout for the demo. Map those to shared auth or adapt the component to use the existing signed-in session. Never add a second password store.
- The transaction callback takes an async query function q(sql, ...values). It returns mysql2 rows or a result header, uses one connection, READ COMMITTED, commit on success and rollback on exceptions. Preserve the zone lock and active-assignment indexes. Keep dateStrings enabled.
- Keep one frontend/src/main.jsx. Import ResourceFlow from "./ResourceApp.jsx" and render <ResourceFlow /> on the resource allocation tab. Keep the team's existing shell, styles.css and Vite config. Proxy /api/resources to the same backend. The standalone index.html is a Vite React shell and requires no Jinja runtime.
- Merge dependencies and scripts into the shared root package.json. Use npm install once to regenerate package-lock.json. Review the lockfile diff. Keep both test suites. The standalone tests launch backend/src/server.mjs with a temporary database and expect demo accounts. Adapt the test boot process and fixtures to the shared test store before running the combined suite.
- Keep a single .gitignore, README and backend/.env.example. Each person creates a local backend/.env. Verify `git check-ignore backend/.env` prints that path. Keep secrets, node_modules and dist out of commits.

## 3. Agree on the visit contract

The demo reads visits.id (signed BIGINT), zone_id, acuity, arrived, status, skill and vitals. It uses EXPECTED, OPEN, CLOSED and CANCELLED. Verify field names, time zone, staff skills and state vocabulary with Module 1. The resource board also uses historical arrivals and first assignment timestamps. Replace its simulated ordering with Module 1's queue order. Redirect the demo INSERT and UPDATE operations on visits in resource-engine.mjs to the teammate's visit service. Coordinate provisional arrivals, cancellations and closures in a shared transaction or reconcile events with idempotent retries. The current UI polls every 15 seconds when idle. Integrate the teammate's live updates after agreeing on the event payloads.

## 4. Verify before opening a pull request

Apply the reviewed migrations to an empty integration database in V1, V2, V3, V4 order. Run npm ci, npm run build and both modules' tests. Sign in, register a fictional visit through Module 1, confirm that it appears in Module 2, assign a bed and doctor, and confirm departure. Check that Module 1 closes the visit and the bed moves to cleaning. Review git status and git diff --cached for unintended changes or credentials before committing.
