# Dental Clinic OS V2

Dental Clinic OS is an English and Arabic Angular 22 app for a single dental practice. Follow a patient from booking through charting, treatment planning and payment. The same workspace tracks lab orders, stock, supplier invoices and doctor compensation.

**The demo runs locally with fictional records.** You can try every role without a server account or database. Use fictional names and files only. Anyone with access to the same browser profile can switch demo roles and view saved data.

Use the browser demo for V2. It saves records and attachments separately from V1. The optional [API client](docs/backend-integration.md) requires a separately hosted ASP.NET Core service and additional integration for rooms and session timing. See the [numeric values agreed for the .NET contracts](docs/enum-contracts.md).

[Try a visit](#try-one-complete-visit) · [Documentation](#documentation) · [Troubleshooting](#troubleshooting-a-first-run) · [License](#license)

## Run the app

Install Git and Node.js with npm. The versions tested here are Node.js **26.13.0** and npm **11.6.2**. The project installs its own Angular CLI.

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

For API mode, start the backend and sign in to a test employee session on the same origin. Angular first requests `GET /api/me` and then loads the [required lists](docs/backend-integration.md#startup-requests). The development proxy forwards `/api/**` to `http://localhost:5080`. Change the target in [proxy.api.json](frontend/proxy.api.json) if your API listens elsewhere. Switching modes leaves demo edits in the browser.

![Dental Clinic OS dashboard in V1](design-previews/blue/clinic-overview-live.jpg)

## Explore V2

- Open **Maya Haddad** (`P-1042`) to see a severe allergy and two insurance policies. On a new invoice, use **Add another policy** to allocate a share to each insurer. For example, 20% and 30% of a 100 JOD invoice leave 50 JOD for the patient.
- In **Medical history**, add an entry and open **Attachments** to link a file. The **Files** tab also accepts general patient files.
- In **Appointments**, group visits by room or dentist. **Find first available time and room** checks the selected day for a slot that fits the patient, dentist and room.
- Choose **Patient in** on a pending or confirmed visit today. Use **Undo session start** if you clicked by mistake. Choose **Patient out** when treatment ends. **History** compares planned and actual times. Clocks show hours and minutes with AM/PM. Durations round to the nearest minute using precise timestamps.
- In **Treatment plans**, enter procedure names as free text. Open `PL-0103` and select **Schedule session**. Book the plan without choosing procedures. At the end of the session, mark the procedures you completed and write a note about work still in progress.
- In **Laboratories**, use the order's next action or open its history to see the available stages. Use **Correct status** to undo a mistaken stage change.

## Try one complete visit

Stay signed in as **Salma Ali** for this example. Note the amount in **Daily collections** for today before you begin.

1. On the dashboard, choose **Add patient**. Enter a fictional name and phone number and save. On the new patient record, select **Book visit** and choose a dentist, room and available time.
2. Open **Dental chart** in the sidebar and find the patient. Select tooth **16**, use **Add finding**, choose **Caries**, optionally select a surface and save. Choose **Plan procedure**. The plan should already show the same patient and tooth.
3. Give the plan a title, enter one procedure priced at **100 JOD** and save. Choose **Create invoice**, leave the discount and insurer share at zero, and confirm the treating doctor and commission.
4. On the invoice, select **Record payment** and save a patient payment of **30 JOD**. The outstanding patient balance should be **70 JOD**. Today's **Daily collections** should increase by **30 JOD**.
5. Reload the page and reopen the invoice to check that the payment persisted. To split the remaining balance with an insurer, continue with the [insured invoice example](docs/data-and-workflows.md#follow-an-insured-invoice).

See the V1 [calendar](design-previews/blue/appointment-calendar-live.jpg), [dental chart](design-previews/blue/patient-chart-live.jpg) and [invoice](design-previews/blue/invoice-live.jpg) screenshots.

## Demo workspaces

| Role | Available work |
| --- | --- |
| Clinic administrator | Dashboard, appointments, patients, charts, plans, laboratories, billing, insurance, inventory, finance, reports and staff |
| Dentist | Own appointments and plans, linked patients and laboratory orders, clinical notes, charts and attachments |
| Receptionist | Scheduling, waiting list, patient registration, administrative patient details and laboratory tracking |
| Accountant | Patient billing, insurance, laboratory accounts, supplier balances, clinic expenses, doctor compensation and reports |

Use the language switch in the sidebar or mobile header to change between English and العربية. Arabic uses a right-to-left layout and digits 0–9. The tooth chart preserves the patient’s anatomical left and right. Under **Appearance** in the sidebar, each staff profile can choose Classic blue or Ice blue on this browser.

## Documentation

| Task | Guide |
| --- | --- |
| Review the project scope and acceptance scenarios | [Project requirements, review draft v1.0 (PDF)](output/pdf/Dental_Clinic_OS_Project_Requirements.pdf) · See page 12 for walkthroughs and page 13 for open decisions. |
| Find a screen, URL or permitted role | [Features and routes](docs/features.md) |
| Follow a booking through Angular | [Frontend architecture and worked example](frontend/README.md#follow-an-appointment-from-click-to-calendar) |
| Trace patient balances, lab costs and commissions | [Records and workflows](docs/data-and-workflows.md) |
| Connect the frontend to .NET | [HTTP endpoints, session, revisions and example JSON](docs/backend-integration.md) |
| Inspect a SQL Server schema offline | [SQL explorer instructions and sample](docs/backend-integration.md#inspect-a-sql-server-schema) |
| Test and submit a change | [Contribution and review guide](CONTRIBUTING.md) |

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

## License

Dental Clinic OS is available under the [MIT License](LICENSE).
