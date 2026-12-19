# Relay ED | Module 2 — Resource Allocation and Ward Flow

A local training simulation built with React 19, Vite 7, Node.js, Express 5, mysql2 and MySQL 5.5.16. Use fictional data only. Clinicians confirm care decisions. Keep the application and legacy MySQL server local. Read MERGE.md before combining repositories. See PRESENTATION.md for the demo script.

## Windows quick start

1. Extract the entire ZIP to a new folder. Keep frontend and backend together. Install **Node.js 24 LTS** including npm. Start your existing **MySQL 5.5.16** service. No Python, Apache or MySQL upgrade is required.
2. Copy **backend/.env.resources.example** to **backend/.env.resources**. From the project folder in Command Prompt you can run `copy backend\.env.resources.example backend\.env.resources`. Open the copy in a text editor. Set DB_USER, DB_PASSWORD, DB_PORT and DB_HOST for your local server. Keep the password quoted and the file private. The default blank password works only if your account actually has one.
3. Leave DB_NAME as **relay_node_demo** for a fresh installation. Use an account permitted to create a database, create tables and read and write data. You can also create an empty database of that name with character set utf8 first and grant access to it. Keep any previous Flask database and your teammate’s database separate.
4. Double-click **Start Resources.bat**. It copies the example settings if no .env exists, installs missing packages, builds the React UI and starts Node. The first installation needs internet access. Keep the window open.
5. Visit **http://127.0.0.1:5050** after the server prints the address. Start with **admin@demo.test** and **FlowDemo!55**. Stop with Ctrl+C. Restarting signs users out and preserves the database.

## Manual startup on Windows, Linux or macOS

Run these commands from the project root after configuring backend/.env.resources.

    npm ci
    npm run build:resources
    npm run start:resources

For development keep the backend running on port 5050. In another terminal run `npm run dev:resources` from the root. Open the address Vite prints, normally http://127.0.0.1:5173. Vite proxies /api requests to Node. The Windows launcher uses the built version, so only one server is needed for your presentation.

## Accounts

All training accounts use **FlowDemo!55**. For the Short stay zone append 2b before @, for example desk2b@demo.test.

| Email | Role and capabilities |
|---|---|
| admin@demo.test | Administrative access, simulated arrivals, assignments, shift planning, skill overrides and history |
| charge@demo.test | Charge nurse with the same supervisory controls |
| desk@demo.test | Coordinator, assignments, beds, ambulance reservations and departures |
| doctor@demo.test | Dr Mira Roy, general and cardiac |
| doctor2@demo.test | Dr Dev Sen, general and trauma |
| doctor3@demo.test | Dr Ana Das, general and paediatrics |
| nurse@demo.test | Triage nurse, confirms ambulance arrivals with clinician-supplied levels |
| medic@demo.test | Paramedic with inbound reservation access only |

## Project map

- [ResourceApp.jsx](../frontend/resources/src/ResourceApp.jsx) handles login, session state, API calls and navigation. [ResourcePages.jsx](../frontend/resources/src/ResourcePages.jsx) contains the resource screens and reusable action forms. Both modules share the Figma-derived components in [ui.jsx](../frontend/src/ui.jsx) and responsive styling in [command.css](../frontend/css/command.css); the earlier resource stylesheets are no longer imported.
- backend/src/resource-server.mjs serves the Vite build and JSON endpoints. resource-mysql.mjs manages mysql2 connections, schema setup and fictional staff and visits. resource-board.mjs filters by zone and computes dashboard data. resource-engine.mjs validates submissions, locks the zone and commits related changes together.
- backend/db/migrations runs in filename order on first startup. V1 and V3 are the supplied tables with the last zones(id) reference corrected. The standalone setup loads backend/tests/fixtures/demo-visits.sql between V1 and V3. V2 is reserved for Module 1. V4 adds an action and access log with unique retry tokens.

## Testing and troubleshooting

From the project root run **npm run test:resources**. It starts a separate Node server on a temporary local port and creates a new relay_test_* database. The tests retain that database for inspection. They check priority ordering, role and zone checks, concurrent bed claims, overrides, transfer confirmation, turnover, reservations, repeated requests, shifts, forecasting and handover. The testing account needs permission to create databases.

- If connection is refused, check that MySQL is running and DB_PORT is correct. For access denied check DB_USER, DB_PASSWORD and database grants. Restart after editing .env.
- If first setup was interrupted, choose a fresh unused DB_NAME. A fresh name also resets the presentation data without erasing earlier work.
- Initial shifts end 11 hours after setup. Schedule a new non-overlapping shift in Roster and click ON DUTY. Only shifts covering MySQL server time count. Release active cases before completing a shift.
- If a dependency install was interrupted, repeat the manual npm ci steps. Use a current Chrome or Edge browser. If port 5050 is busy, close the old local server.

## Scope and assumptions

The sample visit queue uses clinician-supplied ESI levels, then arrival time and visit ID. A doctor can have multiple cases, with one active doctor per visit. Supervisors can override skill mismatches with a recorded reason. The simulated Module 1 integration reads and updates the demo visits table. Before combining modules, use Module 1 V2 in place of the test fixture and replace the simulated visit operations in resource-engine.mjs, resource-board.mjs and resource-mysql.mjs with the teammate's agreed queue, visit lifecycle and event interfaces. Match signed BIGINT visit IDs. The separate Module 1 clinical engine is outside this project.

The dashboard uses first assignment as a proxy for door-to-doctor time over the past 24 hours. The next two full clock hours use up to four matching prior weeks, starting with one seeded week. The warning compares expected arrivals with current free beds. Idle screens refresh every 15 seconds. Refresh manually after editing.

A failed network submission stays in the current tab’s session storage for review and manual retry. Only one pending action is supported. Closing the tab can discard it. A unique request token guards against double submission. Database errors require review. Sessions use local memory and password hashes use scrypt. The demo lacks clinical validation, production encryption at rest and tamper-proof auditing.
