# Module 1 · ED triage and acuity engine

**Synthetic-data simulation only. Software recommends and alerts; a clinician makes the medical decision.** The suggestion model demonstrates the Emergency Severity Index (ESI) decision sequence: immediate lifesaving intervention, high-risk presentation, then expected resource categories (two or more / one / none). It is not a validated ESI implementation. The PDF's example red flags prompt review; simple limits check data entry, not whether a reading is safe. No paediatric-specific protocol or clinical sign-off is claimed.

## Resource flow (Module 2)

Both modules share the root backend and frontend directories and npm installation. Module 2 uses backend/src/resource-*.mjs and frontend/resources/. Its server, login, and database remain separate. See [resource flow setup](./docs/resource-flow.md).

## ED Command frontend

Both modules now use the supplied Figma Make design: the navy navigation, Inter typography, page headers, summary cards, queue filters, acuity badges, tables, forms, and mobile navigation. Shared presentation components live in [ui.jsx](./frontend/src/ui.jsx), with the reference's Tailwind 4.2.2 styling compiled through Vite from [command.css](./frontend/css/command.css). The supplied favicon is included. React remains JavaScript/JSX; the existing Jinja shell, Node/Express servers, MySQL adapters, business rules, permissions, and separate module sessions are unchanged.

The reference's fictional client-side data and freely selectable demo roles are not used in the connected application. Data and permissions come from the existing APIs. Clinical observations still require a separate acuity confirmation; operations retain their existing assignment, disposition, reservation, roster, and handover rules. The backend does not supply every reference display field (such as patient names); the interface shows available visit identifiers rather than inventing values.

Sidebar links between the modules default to clinical port 3000 and resource port 5050. For different deployment addresses, set `VITE_TRIAGE_URL` and `VITE_RESOURCE_URL` when building. Each module still requires its own sign-in. This frontend change does not merge their databases or visit identifiers.

Run `npm run build` and `npm run build:resources` to update both served frontends. Run `npm run test:ui` for browser regression checks covering clinical confirmation, required override reasons, alert acknowledgement, read-only roles, bed assignment, retry tokens, navigation, and desktop/mobile overflow. These tests use synthetic isolated fixtures, not hospital data. They use installed Microsoft Edge on Windows; elsewhere install Chromium with `npx playwright install chromium`, or set `PLAYWRIGHT_CHANNEL` to an installed browser channel. Existing backend checks remain `npm test` and `npm run test:resources` (the latter requires the resource database settings).

## Project layout

```text
Hospital Management System/
├── backend/
│   ├── src/                 server.mjs (HTTP), engine.mjs (triage), mysql.mjs (database)
│   ├── db/migrations/       V2__triage.sql (Module 1 schema)
│   ├── tests/               triage.test.mjs, test-store.mjs
│   ├── .env.example         shared blank configuration
│   └── .env                 private local configuration; not committed
├── frontend/
│   ├── src/main.jsx         React entry point and triage UI
│   ├── css/styles.css       shared styles
│   ├── index.html           Jinja template for the HTML shell
│   └── vite.config.mjs      Jinja rendering, React build and dev API proxy
├── package.json             shared commands and dependency versions
├── package-lock.json        reproducible npm installs
├── .gitignore
├── Hospital ED Triage Two-Module Plan.pdf
└── README.md
```

For a new checkout, copy [backend/.env.example](./backend/.env.example) to `backend/.env` and enter your own local MySQL settings. Use the root npm scripts for both layers. Vite renders the Jinja shell using a JavaScript implementation; React owns the interactive screens. Do not put credentials or patient data in the template. Keep each module's business logic, tests, and numbered migrations separate within these shared folders. Generated directories (`node_modules/` and `frontend/dist/`) are not source files.

| Directory | Responsibility |
| --- | --- |
| [frontend/](./frontend/) | Browser interface: React components in src/, CSS in css/, built with Vite. |
| [backend/src/](./backend/src/) | HTTP routes, triage rules, scheduling, and persistence. |
| [backend/tests/](./backend/tests/) | Automated tests for Module 1 behavior. |
| [backend/db/migrations/](./backend/db/migrations/) | Module 1 database schema. |

Node serves the built React app. For frontend development, run npm run dev alongside the backend; Vite proxies API requests to port 3000.

## Run the demo

**Existing hospital database:** If your visits table contains `current_acuity` and your database has `reassessment_tasks`, do not apply the alternative V2 demo schema over it. The server selects the hospital adapter automatically. For a new installation of this existing schema, apply [the Module 1 audit extension](./backend/db/migrations/triage_activity.sql) once. Arrival registration uses the existing numeric patient ID and validates age against the registered birth date. The shared users, staff, and zones must be populated before staff can sign in.

Use Node.js 24. From the project root, run:

    npm ci
    npm run build

Fill in MYSQL_DATABASE, MYSQL_USER and MYSQL_PASSWORD in backend/.env (local host and port default to 127.0.0.1:3306). The Node backend connects through mysql2 to your existing local MySQL database. Startup does not run migrations or create users. Use a synthetic project database with Module 1 tables and existing active staff, users and zones.

    npm start

Open http://127.0.0.1:3000 and sign in with your staff email and password. The backend checks the bcrypt hash and obtains the role and zone from MySQL. For the local synthetic accounts, use triage@example.invalid, charge@example.invalid or doctor@example.invalid with password TriageDesk!2026. Sign out to switch roles; use separate browser profiles for simultaneous sessions.

1. Register an arrival. Reusing the same patient ID before closure requires explicit duplicate confirmation.
2. Open the visit. Enter vitals, discriminators, high-risk/lifesaving findings and expected resources. Recording a reading displays a suggestion but does not change the confirmed acuity.
3. Confirm a level; changing the suggestion requires a reason. In the zone queue, assessed patients sort by confirmed level ascending, red-flag count descending, arrival time, then ID. Unassessed arrivals remain explicitly marked awaiting triage.
4. For reassessment, open the due list, record another assessment, then confirm it. Demonstration intervals for levels 1–5 are 2, 10, 30, 60 and 120 minutes. Level 1 means immediate clinical attention; its interval is not permission to wait. Expiry adds a prompt, never an automatic level change.
5. Try a synthetic SpO₂ of 89%. The registering nurse's inbox gets the alert. Leave it unacknowledged: after two minutes it routes to the zone charge nurse, then after another two minutes to the zone duty doctor. Acknowledgement requires a reason.
6. Add another observation and select a measurement in the trend chart to compare the last 20 readings by time.
7. Inspect the visit audit for proposal, confirmation, override, reassessment, escalation and acknowledgement details. Database triggers reject audit edits and deletion.

Run the automated suite with `npm test`. The tests advance a simulated clock instead of sleeping for clinical deadlines.

## Integration boundary

[V2__triage.sql](./backend/db/migrations/V2__triage.sql) defines the six Module 1 tables for local MySQL 5.5.6. On a new project database, apply it after the base reference migration. MySQL 5.5 does not enforce CHECK clauses; validation is performed in the backend. Audit UPDATE and DELETE are rejected by triggers. Tests use an isolated SQLite fixture only; the running application has no SQLite fallback.

The authenticated `GET /queue` exposes the session's zone queue. [Engine](./backend/src/engine.mjs) also exposes `getPriorityQueue(zone)`. Queue rows contain visit ID, zone ID, confirmed level (null before confirmation), status, epoch-millisecond arrival time, red-flag score and reassessment indicator. Status vocabulary: UNTRIAGED, WAITING, CLOSED. In-process AcuityChanged events publish after commit with visitId, zone, previous, level and assessment; immutable event rows retain the history. Authorized nurse requests to `POST /Encounter/:id/close` end queue tracking with a reason and expected version; this does not perform a disposition. Browser updates use server-sent events and the next scheduled deadline, not a one-second polling loop.

This local simulation uses existing active staff identities and their assigned zones. It does not supply Module 2 authentication, clinician rostering, external paging, or production delivery guarantees.
