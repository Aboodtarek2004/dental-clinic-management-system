# Dental Clinic OS

Dental Clinic OS is an Angular 22 frontend for a single dental practice. A team member can follow a visit from booking to a tooth finding, treatment plan, invoice and payment. The dashboard brings the day’s appointments, receipts, pending insurance claims and low-stock alerts into one view.

The frontend runs as a standalone demo with fictional records or as a client for an ASP.NET Core API. The .NET service and database are maintained separately. The [backend integration guide](docs/backend-integration.md) defines the required endpoints, session and response formats.

## Start here

| I want to… | Start with |
| --- | --- |
| Run the app and try a patient visit | [Local setup](#run-the-app) and [visit walkthrough](#try-one-complete-visit) |
| Connect the frontend to .NET | [Run modes](#choose-a-run-mode) and [API contract with sample JSON](docs/backend-integration.md) |
| Find a screen, its URL and the code to change | [Feature and route guide](docs/features.md) |
| Understand `features/`, `ui/` and `core/` | [Frontend architecture and worked booking example](frontend/README.md#follow-an-appointment-from-click-to-calendar) |
| Trace which records a workflow reads or changes | [Data and workflow guide](docs/data-and-workflows.md) |
| Test a change and hand it to a teammate | [Contribution and review guide](CONTRIBUTING.md) |

## Run the app

Use Git, Node.js **26.13.0** and npm **11.6.2** to reproduce the handoff environment. The Angular CLI is installed with the project. Sign in to GitHub with an account that has access to this private repository.

```sh
git clone https://github.com/Aboodtarek2004/dental-clinic-management-system.git
cd dental-clinic-management-system/frontend
npm ci
npm start
```

Open the [local dashboard](http://127.0.0.1:4201/overview). The first session opens as **Salma Ali**, the demo clinic administrator. Select the staff name or avatar in the top bar to try another role. Stop the development server with `Ctrl+C`.

### Choose a run mode

Run these commands in `frontend/` after `npm ci`. Stop the running development server before switching modes.

| Mode | Local development | Production build | Data source |
| --- | --- | --- | --- |
| Demo | `npm start` | `npm run build` | Fictional records and browser storage. Select a demo employee in the header. |
| API | `npm run start:api` | `npm run build:api` | Records and employee identity come from the signed-in server session. Patient and lab files use HTTP. |

For API mode, start the backend and establish a test employee session on the same origin. Angular reads the signed-in employee from `/api/me` and gets records from feature endpoints such as `/api/patients` and `/api/appointments`. The development proxy defaults to `http://localhost:5080`; change the target in [proxy.api.json](frontend/proxy.api.json) if your API listens elsewhere. Demo edits stay in the browser when switching modes.

![Dental Clinic OS dashboard](design-previews/blue/clinic-overview-live.jpg)

## Try one complete visit

1. On the dashboard, select **Add patient** and enter a fictional patient. In their record, select **Book visit**. The calendar checks both the patient’s and the dentist’s availability.
2. Open **Dental chart** in the sidebar and choose the patient. Select a tooth by its FDI number, record a finding, then use **Plan procedure** to carry that patient and tooth into a new treatment plan.
3. As the administrator, open the saved plan and choose **Create invoice**. Confirm the treating doctor and commission for this invoice. Record a partial patient payment and check the remaining balance. For an insured invoice, enter the insurer's share, review the claim in **Insurance**, then record the insurer's payment when it arrives.
4. Return to the dashboard and open **Daily collections** to see the invoices with payments received on the selected date. In **Reports**, choose a day, week or month and export the results to Excel.

## Demo workspaces

| Role | Available work |
| --- | --- |
| Clinic administrator | Dashboard, appointments, patients, charts, plans, laboratories, billing, insurance, inventory, finance, reports and staff |
| Dentist | Own appointments and plans, linked patients and laboratory orders, clinical notes, charts and attachments |
| Receptionist | Scheduling, waiting list, patient registration, administrative patient details and laboratory tracking |
| Accountant | Patient billing, insurance, laboratory accounts, supplier balances, clinic expenses, doctor compensation and reports |

Use the language switch in the sidebar or mobile header to change between English and العربية. Arabic uses a right-to-left layout. The tooth chart preserves the patient’s anatomical left and right. Under **Appearance** in the sidebar, each staff profile can choose Classic blue or Ice blue on this browser.

## Troubleshooting a first run

| Symptom | What to check |
| --- | --- |
| npm cannot find `package.json` | Run npm commands inside `frontend/`, the directory containing the [package manifest](frontend/package.json). |
| Port 4201 is busy | Stop the other development server or run `npm start -- --port 4202` and open the address printed in the terminal. The new port has its own demo data. |
| A sidebar item is missing or a direct URL redirects | Check the selected staff profile. The [feature guide](docs/features.md) lists the roles that can open each area. |
| The API workspace fails to open | Check the status of `GET /api/me`. A 401 requires a signed-in session. For a connection failure, check the API listener and proxy target. A 200 response must match the [session contract](docs/backend-integration.md#session-and-revisions). |
| The API asks for a reload after a save | Reload and check the record before retrying. A stale revision or an interrupted response can trigger this message. |
| A teammate sees different demo records | Each browser origin has its own data. Use the same host and port to reopen your demo, or a fresh browser profile to reproduce the initial seed. |

## Verify a change

From `frontend/`, run the tests and build each mode.

```sh
npm test -- --watch=false
npm run build
npm run build:api
```

Both builds write to `frontend/dist/dental-clinic/browser/`. Deploy the output of the mode you intend to serve. For the connected build, route `/api/**` to ASP.NET Core before applying the `index.html` fallback for Angular routes.

The [Angular workspace](frontend/angular.json) defines the development server, test runner and production build. The [contribution guide](CONTRIBUTING.md) gives manual checks by workflow.
