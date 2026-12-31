# Frontend developer guide

Dental Clinic OS is a browser-based Angular 22 application. Start with the [project README](../README.md) to run it. For a specific ticket, find the screen in the [route guide](../docs/features.md) or look up the affected records in the [data guide](../docs/data-and-workflows.md).

## From a URL to a screen

1. [main.ts](src/main.ts) loads the public patient form separately on `/review` and bootstraps the standalone `App` component on staff routes. See the [session review guide](REVIEW_API.md) for the demo and API contracts. [app.config.ts](src/app/app.config.ts) registers the HTTP client and initializes the language and clinic workspace before routing. In API mode the app waits for the authenticated workspace. A failed load shows a retry action.
2. [app.html](src/app/app.html) renders the desktop sidebar, mobile drawer, header, feedback region and `router-outlet`. [app.ts](src/app/app.ts) uses the active staff profile to build the menu. The shell stays mounted as the user navigates.
3. [app.routes.ts](src/app/app.routes.ts) maps URLs to standalone pages loaded with `loadComponent()`. Its `permitted` guard checks the first URL segment against the role list in [navigation.ts](src/app/core/navigation.ts). Laboratory order creation and editing have an additional clinical-role guard.
4. The routed component injects a store and reads Angular signals. A component's `.ts` file handles selection, form state and actions. Its `.html` template binds those values to controls, tables and dialogs. For example, `/inventory/purchases` loads [Purchases](src/app/features/finance/purchases.ts) and its [template](src/app/features/finance/purchases.html).

## Where the code lives

Paths below are relative to `frontend/`.

| Directory | Responsibility | Example |
| --- | --- | --- |
| [src/app/features](src/app/features) | Screens grouped by clinic workflow. The route table gives the exact component for each URL. | `operations/inventory.ts` renders materials and stock movements. `finance/purchases.ts` renders purchase invoices under the same Inventory menu. |
| [src/app/ui](src/app/ui) | Controls used across features, including modal dialogs, badges, patient pickers, the tooth chart and workspace search. | Purchase and treatment forms both use `ui/dialog.ts`. |
| [src/app/core](src/app/core) | TypeScript models, shared state, domain operations and calculations. | `models.ts` defines `ClinicData`, `accounts.ts` defines the finance records, and `clinic-store.ts` owns the state signal. |
| [src/app/core/i18n](src/app/core/i18n) | Language selection, message catalogs, layout direction, dates, numbers and currency formatting. | Templates call `i18n.t()` or `i18n.label()`. Stored status values stay stable across language changes. |
| [src/styles.css](src/styles.css) and [public](public) | Shared typography, appearance variables, tables, form layouts and modal styles. Static assets are served from `public/`. | The shared icon component references symbols in `public/interface.svg`. Feature-specific layouts can have a colocated `.css` file. |

## Follow an appointment from click to calendar

Use **Appointments → New appointment** as an example of where a change belongs. The same form also opens when booking a waiting-list entry.

| Step | What happens | Open this file |
| --- | --- | --- |
| 1. Open the form | The appointments page chooses the date, opens the editor and handles its saved or dismissed event. This interaction belongs to the scheduling feature. | [Page template](src/app/features/appointments/appointments.html) |
| 2. Choose a patient | The shared picker searches patients visible to the active profile. Selecting a result emits its ID through `valueChange`. The editor copies that ID into its `patientId` form control. The same picker works on the insurance policy form. | [Picker](src/app/ui/patient-picker.ts) · [Booking form binding](src/app/features/appointments/appointment-editor.html) · [Policy form](src/app/features/operations/coverage.html) |
| 3. Submit | `AppointmentEditor.save()` checks the form, builds an appointment and passes it, plus an optional waiting-list ID, to `ClinicStore.saveAppointment()`. A failed save leaves an error in the editor. | [Editor](src/app/features/appointments/appointment-editor.ts) |
| 4. Check and save | The store runs the booking rules against the latest records. They check the patient, dentist, room and linked plan. A successful booking removes the waiting-list entry in the same write. | [Booking rules](src/app/core/records/appointments.ts) · [Schedule conflicts](src/app/core/scheduling.ts) |
| 5. Refresh the calendar | The editor emits the saved date. The page reads the visits signal and displays the booking for that day. | [Calendar](src/app/features/appointments/appointments.ts) · [Booking tests](src/app/features/appointments/appointments.spec.ts) |

If a ticket changes how patient suggestions look in every form, start in `ui/patient-picker.html`. If it changes which fields appear when booking, start in `features/appointments/appointment-editor.html`. If it changes what counts as an overlap, start in `core/scheduling.ts`.

### Angular terms used in this flow

| Code you will see | Meaning in this project |
| --- | --- |
| `@Component`, `imports`, `templateUrl` | A standalone component declares the controls its template uses. Open the linked HTML file to see the buttons, form bindings and child components. |
| `input()`, `output()`, `model()` | A parent supplies inputs such as the booking date. A child emits events such as `saved`. A model like the picker's `value` also exposes a change event for its parent. |
| `signal()`, `computed()` | A signal holds a value that can change, such as the search query. A computed value, such as the matching patients, updates when the signals it reads change. Templates read them with parentheses. |
| `inject()`, Reactive Forms | The editor gets its shared store through Angular dependency injection. `FormBuilder` groups fields and validators, and `formControlName` binds a field in the template to its control. |

### Project files outside the feature folders

| File | Change it when… |
| --- | --- |
| [package.json](package.json) and [package-lock.json](package-lock.json) | You change a dependency or npm script. The lockfile records the resolved packages installed by `npm ci`. |
| [angular.json](angular.json) | You change the development host or port, production bundle budgets, global styles, build assets or test target. |
| [tsconfig.json](tsconfig.json), [tsconfig.app.json](tsconfig.app.json) and [tsconfig.spec.json](tsconfig.spec.json) | You change TypeScript or template checks or which files are compiled for the app and tests. Shared settings include strict TypeScript and strict Angular templates. |
| [src/index.html](src/index.html) and [src/main.ts](src/main.ts) | You change the HTML host or how the root component starts. The [design previews](../design-previews) contain screenshots used by the project docs. |

## How shared state works

Start in [ClinicStore](src/app/core/clinic-store.ts) to follow a write from a screen to local storage or the API. The functions in [core/records](src/app/core/records) check the latest state and return the updated collections. Keep unchanged collections by reference so both persistence paths can tell what changed.

| Workflow | Where to change its rules |
| --- | --- |
| Registration, medical history and allergies | [patients.ts](src/app/core/records/patients.ts) |
| Rooms, booking and waiting lists | [appointments.ts](src/app/core/records/appointments.ts) |
| Plan validation, linked procedures and session notes | [plans.ts](src/app/core/records/plans.ts) |
| Issuing invoices, receipts and duplicate requests | [billing.ts](src/app/core/records/billing.ts) |
| Policy matching and claim approvals | [claims.ts](src/app/core/records/claims.ts) |
| Preventing changes to a running session's plan or an archived patient's records | [guards.ts](src/app/core/records/guards.ts) |

[Procedure rules](src/app/core/procedures.ts) are shared by the plan and invoice forms and their save operations. [AccountDateFilter](src/app/features/finance/account-period.ts) gives each expense, insurance and doctor account screen independent date controls. [Its tests](src/app/features/finance/account-period.spec.ts) cover presets, custom dates and calendar boundaries.

[ClinicStore](src/app/core/clinic-store.ts) is a root-provided Angular service. In API mode it loads the signed-in employee and records from the [session service](src/app/core/api/session.api.ts) and [feature API services](../docs/backend-integration.md#where-to-connect-each-feature). In demo mode [DemoWorkspace](src/app/core/demo-workspace.ts) builds fictional records using [seed.ts](src/app/core/seed.ts) and [account-seed.ts](src/app/core/account-seed.ts), then overlays the collections saved in this browser. Pages read the store's read-only `data` signal or derived signals such as `plans`, `lowStock` and `pendingClaims`. A page can keep its search query or open dialog in a local signal.

A write goes through `ClinicStore.mutate(current => next)`. The callback checks the latest records and returns new versions of the affected collections. The store persists those collections together and publishes the new state. Angular `computed()` values then refresh dependent views. In demo mode, Web Locks serialize commits across tabs where available, and storage events reload changes. In API mode, the server checks the revision and returns the committed records.

```mermaid
flowchart TD
    Form["Feature form"] --> Action["AccountStore or LaboratoryStore"]
    Form --> Clinic["ClinicStore"]
    Action --> Clinic
    Clinic -->|Demo| Snapshot["Browser snapshot"]
    Clinic -->|API| Server["Feature API service"]
    Snapshot --> State["ClinicData signal"]
    Server -->|Committed records| State
    State --> Page["Feature tables"]
    State --> Totals["Dashboard and report totals"]
```

## Follow a purchase from form to dashboard

Consider an invoice for ten units at 18 JOD each. The UI exposes three actions because each changes a different part of the clinic's records.

| User action | Code path | Observable result |
| --- | --- | --- |
| Create the 180 JOD invoice | [PurchaseDialog](src/app/features/finance/purchase-dialog.ts) collects the supplier and line items with Reactive Forms. [AccountStore.purchase()](src/app/core/account-store.ts) validates and saves the invoice. | The clinic owes 180 JOD, stock stays at its opening quantity, and the receipt status is **Not received**. |
| Confirm delivery of four units | `AccountStore.receive()` checks the remaining quantity, batch and expiry. [applyMovement()](src/app/core/inventory-accounting.ts) recalculates the quantity and stock value. One commit saves both the receipt and the inventory changes. | On-hand stock increases by four, six units remain to receive, and the payable stays at 180 JOD. |
| Pay the supplier 100 JOD | [PaymentDialog](src/app/features/finance/payment-dialog.ts) sends a supplier payment target and invoice reference to `AccountStore.pay()`. | The outstanding amount becomes 80 JOD and cash outflows increase by 100 JOD. |

[accounts.ts](src/app/core/accounts.ts) derives receipt status, payment status and balances from the records. [Finance Overview](src/app/features/finance/finance-overview.ts) reads `financialSummary(store.data())`. [Account reports](src/app/core/account-reports.ts) use the same underlying records for the selected period. Monetary fields use integer fils. A form converts 18 JOD to `18000` fils before saving, and the language service formats the display.

## Other workflows and their owners

| Workflow | Start at the screen | Follow the business rule |
| --- | --- | --- |
| Appointments and waiting list | [Booking editor](src/app/features/appointments/appointment-editor.ts) | [Booking rules](src/app/core/records/appointments.ts) call [scheduleError()](src/app/core/scheduling.ts) to check dentist hours and prevent double-booking the patient, dentist or room. A successful booking also removes the linked waiting-list entry. |
| Dental chart and treatment plans | [Dental chart](src/app/features/patients/dental-chart.ts) and [plan editor](src/app/features/plans/plan-editor.ts) | The chart passes the patient ID and FDI tooth number to the plan editor. [dentition.ts](src/app/core/dentition.ts) contains tooth definitions and FDI validation. |
| Patient billing and insurance | [Billing](src/app/features/billing/billing.ts) and [insurance](src/app/features/operations/insurance.ts) | [finance.ts](src/app/core/finance.ts) calculates invoice totals, payer balances and payment limits. `ClinicStore.recordPayment()` records patient and insurer receipts. |
| Doctor compensation | [Invoice commission form](src/app/features/billing/invoice-commission-dialog.ts), [procedure completion](src/app/features/plans/procedure-posting.ts) and [doctor accounts](src/app/features/finance/doctors.ts) | In commission mode, each patient invoice has its own doctor and commission, entered as a percentage or a fixed JOD amount. Staff profiles can suggest a percentage. [Invoice commission rules](src/app/core/invoice-commission.ts) post earnings once the terms and treatment completion are confirmed. A change to posted earnings creates an adjustment. A completed 150 JOD procedure at 30% earns 45 JOD regardless of patient collections. |
| Clinic expenses | [Expenses](src/app/features/finance/expenses.ts) | `AccountStore.expense()` records a bill. `AccountStore.pay()` records each partial or full payment against it. |
| Dental laboratories | [Laboratory screens](src/app/features/laboratories) | [LaboratoryStore](src/app/core/laboratory-store.ts) handles order transitions, cost changes and lab payments. [laboratory.ts](src/app/core/laboratory.ts) derives deadlines and period activity. |

## Browser storage and API integration

### Dentist pay structure

A clinic administrator can choose **Staff → Pay structure → Fixed salary** for the entire clinic. This bypasses commission entry, removes the compensation views and stops new commission postings. Enter salaries manually under **Expenses → Salaries**. Existing earnings and payments remain in the financial totals. Selecting **Invoice commission** restores the detailed views. The demo stores this choice per workspace. A missing `doctorCommissions` flag preserves the existing commission workflow.

In API mode, return the clinic's boolean `doctorCommissions` in `GET /me` for every role. The administrator saves with `PUT /settings/doctor-commissions` and a JSON body such as `{"enabled":false}`. Use the same `If-Match` and response `ETag` as other writes. The client reloads `/me` to verify the change. Enforce administrator access and the pay structure on the server. In salary mode accept invoices without commission terms, skip commission postings, reject new rate and payout writes, and keep authorized history available for existing balances and invoice locks. Omit commission breakdowns from reports while retaining historical transactions in the totals.

### Names and expenses

Patient and staff forms require `firstName`, `middleName` and `lastName` on creation and edit. Each part can contain multiple words. The adapters send the three fields separately to `/patients` and `/staff` and derive `name` for display. Old records with a single display string remain readable. Review the suggested parts and supply missing ones before saving. Directory searches accept either the full name or the first and last names together.

The expense register supports full and partial payments from the row action. Its outstanding balance reflects all active installments, even when the date filter limits the payments shown.

Demo records, selected employee and attachments use the stores below. In API mode, only language and appearance preferences use browser storage.

| Storage | Contents |
| --- | --- |
| Local storage, `dental-clinic-os.v2` | Versioned snapshot containing the seed date and changed clinic collections. |
| Session storage, `dental-profile` | Selected demo employee for the current tab. |
| Local storage, `dental-clinic.language` and `dental-clinic.appearance.<staff-id>` | Browser language preference and each profile's appearance. |
| IndexedDB, `dental-clinic-files-v2`, object store `files` | Patient files and laboratory attachment blobs. [attachments.ts](src/app/core/attachments.ts) manages the database. Laboratory records hold attachment IDs. |

An existing browser keeps its seed date and overlays saved collections. When adding a collection, check both a fresh seed and an older snapshot in `readSnapshot()`. If local storage fills up, the shell displays a notice and new changes last for the current session. For a fresh demo without disturbing saved work, open the app in a separate browser profile.

Run `npm run start:api` for server-backed records and attachments. The connected build loads employee identity from the server, sends changes through `ClinicStore.mutate()` and refreshes the affected resource lists. See the [backend integration guide](../docs/backend-integration.md) for proxy setup, endpoints, example payloads and first-run checks.

## Medical history and patient files

The V2 patient record exposes `?section=history` to dentists with patient access and clinic administrators. A history entry has a numeric `historyId`, the existing patient reference `patientId`, numeric `type`, `description`, `recordedAt` and nullable `resolvedAt`. The numeric values in [contracts.ts](src/app/core/contracts.ts) match `enMedicalHistoryType`.

| Type | Value |
| --- | --- |
| Disease | 1 |
| Medication | 2 |
| Surgery | 3 |
| ClinicalNote | 4 |
| Other | 5 |

Snapshot version 6 preserves prior notes as clinical notes and converts legacy medication and unclassified history text to types 2 and 5. Undated text keeps a null recording time in the demo. New entries use the time of creation. Resolving an entry sets its end time and reopening clears it. Each patient file can reference one history entry for the same patient or remain general. Missing and null `historyId` values both denote general files. The link can change without replacing the file. Laboratory attachments remain separate.

The optional [API adapter](src/app/features/patients/patients.api.ts) assumes the following routes for backend integration. The offline demo uses local storage and IndexedDB.

| Request | Expected behavior |
| --- | --- |
| `GET /medical-history` | Return the authorized list with numeric IDs and type codes. Existing `/clinical-notes` rows are shown separately in the timeline. Return each note in one collection only. |
| `POST /patients/{patientId}/medical-history` | Create an entry and assign its history ID on the server. Patient registration can include a `medicalHistory` array in the same transaction. |
| `PUT /patients/{patientId}/medical-history/{historyId}` | Edit the entry, retaining its ID, owner and recording time. History writes follow the workspace revision protocol. |
| `POST /patients/{patientId}/files` | Accept multipart `file` with optional `historyId`. Include the nullable link in the files list. |
| `PUT /patients/{patientId}/files/{fileId}/history` | Change the link using `historyId` and `previousHistoryId`. A null target removes the link. Reject stale updates and cross-patient references. |

The server must enforce clinical access and matching patient ownership on every read and write. These routes are covered with mock HTTP tests.

## Making and checking a change

For a new financial report, start in [account-reports.ts](src/app/core/account-reports.ts). Clinic activity and laboratory expense calculations live in [clinic-reports.ts](src/app/core/clinic-reports.ts). The [reports screen](src/app/features/operations/reports.ts) selects the sections and summary figures for the current filters. The [Excel export](src/app/features/operations/report-workbook.ts) uses those same sections and figures.

For a new page, register its lazy route in `app.routes.ts`, update the appropriate navigation entries, and reuse shared controls and language keys.

Tests live next to the code they exercise. [Account store tests](src/app/core/account-store.spec.ts) cover posting rules, retry behavior and balances. [Finance page tests](src/app/features/finance/account-pages.spec.ts) exercise routed components, real forms and confirmation actions. [Language tests](src/app/core/i18n/language.spec.ts) cover locale changes and chart orientation.

Run the checks from `frontend/`.

```sh
npm test -- --watch=false
npm run build
npm run build:api
```

The build checks TypeScript, unused local declarations and parameters, and Angular templates and writes the browser bundle to `dist/dental-clinic/browser/`. Build and serve settings live in [angular.json](angular.json).
