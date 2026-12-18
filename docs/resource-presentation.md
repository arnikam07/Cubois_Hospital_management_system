# Relay ED | Five-minute Module 2 demo

## Before presenting

Start MySQL 5.5.16 and run Start Resources.bat. Complete the first installation before the presentation. Keep the terminal open. Visit http://127.0.0.1:5050 in a regular window as admin@demo.test and in a private window as doctor@demo.test. Both use FlowDemo!55. Check that doctors are on duty in Roster. For a fresh set of demo visits, choose a new empty database name in backend/.env.resources before starting.

## 0–1 minute | Explain the goal

“Module 1 supplies the triage priority. My module helps the coordinator find a bed and a qualified doctor, then tracks when the bed can be used again. The clinician makes the care decision.”

Show Overview. Point to waiting patients, free beds and doctors on duty. Explain that the forecast uses previous arrivals at the same weekday and hour.

## 1–2 minutes | Show the code

Open these files side by side.

| File | What to point out |
|---|---|
| frontend/resources/src/ResourceApp.jsx | React state, navigation, login and fetch calls |
| frontend/resources/src/ResourcePages.jsx | The Confirm bed form submits the visit and bed IDs |
| frontend/css/resource-flow.css | Layout and bed status colours |
| frontend/resources/src/ResourceApp.jsx | Form submission, idle refresh and manual retry after a lost connection |
| backend/src/resource-server.mjs | Express receives JSON and checks the signed session |
| backend/src/resource-engine.mjs | action checks permissions and allocate records the bed assignment |
| backend/db/migrations/V3__resource_flow.sql | The assignment table and unique keys that protect active assignments |
| backend/src/resource-board.mjs | Simulated Module 1 queue for this demonstration |

**React → Node.js / Express → mysql2 → MySQL 5.5.16**

Vite builds React into files the browser loads from Node. In browser developer tools, open Network and filter by Fetch/XHR. Refresh Overview to show GET /api/resources/board?page=Overview. Confirm a bed to show POST /api/resources/action. Express checks the session, role and zone. The mysql2 driver runs parameterized SQL inside a transaction. React reads the updated JSON and redraws the dashboard. Database credentials stay on the server.

**Why both React and Vite?** React manages screen components and state. Vite runs the development server and builds the frontend for the presentation. Node executes the backend JavaScript. Express handles routes and mysql2 connects to MySQL.

## 2–4 minutes | Follow one visit

1. In the admin window, open Queue and note a cardiac visit number. Assign a bed and Dr Mira Roy to that same visit. Show Occupied under Beds.
2. Refresh Queue in the doctor window. Select ADMIT_WARD, enter Ward A and record the decision.
3. In the admin window, open Transfers. Before confirming, show that the bed is still occupied. Confirm departure, then show Cleaning under Beds. Mark it Available after simulated cleaning.
4. Open History to show who recorded each action.

## 4–5 minutes | Discuss reliability

**What if two coordinators choose the same bed?** The backend locks the zone row with SELECT FOR UPDATE, then checks the current bed state. The second request waits and sees the first assignment. Show the concurrent requests in backend/tests/resources.test.mjs. This works on MySQL 5.5.16.

**What else can I demonstrate?** Reserve an available bed from Inbound and cancel the alert. Open Handover to show the generated summary and pending tasks. Show how a charge nurse schedules a shift in Roster.

**What remains for the team?** Replace the simulated visit source with Module 1 and agree on queue ordering and updates. This is a training prototype with fictional data.
