# Connect Angular to ASP.NET Core

> **V2 integration status**
> Use `npm start` to try V2 with local data. The existing HTTP adapter covers the earlier workflows. Before using V2 with a server, support the [updated models](../frontend/src/app/core/models.ts), read and write the [agreed numeric enum codes](enum-contracts.md), add room management and enforce booking conflicts on the server. Entry and exit must update the visit and any linked plan session atomically. The API build alone does not verify a backend. Support multiple insurer shares on one invoice and check receipts against the correct claim.

The frontend has two build modes. From `frontend/`, run `npm start` for the browser demo or `npm run start:api` for the connected app. Both use `http://127.0.0.1:4201`. In API mode the development server forwards `/api/**` to `http://localhost:5080`. Set the target in [proxy.api.json](../frontend/proxy.api.json) to your ASP.NET Core listener and restart Angular. Use a trusted certificate if the target uses HTTPS.

For deployment, run `npm run build:api`, serve `dist/dental-clinic/browser/`, and route `/api/**` on the same origin to ASP.NET Core before the SPA fallback. The ordinary `npm run build` builds the demo. The connected build reads the workspace before routing and keeps clinic data in memory. Language and appearance are browser preferences. Existing demo records and files stay in the demo.

## Startup requests

Start with the browser's Network tab. [SessionApi](../frontend/src/app/core/api/session.api.ts) reads the employee ID and revision. [ClinicResources.load()](../frontend/src/app/core/api/clinic-resources.ts) then requests all 26 lists in parallel. The router waits for those requests to finish.

| What to inspect | Expected response |
| --- | --- |
| `GET /api/me` | HTTP 200 with `{"profileId":"employee-1","doctorCommissions":true}` and a strong, quoted `ETag` such as `"r41"`. |
| `GET /api/staff` with `If-Match: "r41"` | A JSON array containing the active employee with that exact ID and a [recognized role](../frontend/src/app/core/models.ts). Include the dentists available for assignment. |
| The other 25 list requests with the same `If-Match` | JSON arrays, including the three `?deleted=true` lists. Return `[]` for an empty list. A 404, a wrapped object such as `{"items":[]}` or an HTML fallback prevents startup. |
| Requests after the shell opens | [View queries](#dashboards-reports-search-and-alerts) also send `If-Match`. For example, an administrator on the dashboard needs the overview and alert responses. |

For a test clinic with an administrator and one dentist, the staff list can look like this.

```json
[
  {
    "id": "employee-1", "name": "Demo Admin", "role": "Clinic administrator",
    "active": true, "email": "admin@example.test", "start": "08:00", "end": "18:00"
  },
  {
    "id": "dentist-1", "name": "Demo Dentist", "role": "Dentist",
    "active": true, "email": "dentist@example.test", "start": "08:00", "end": "18:00"
  }
]
```

If the app fails before showing a page, inspect the first failed list and confirm the response body, status and revision. If all lists succeed, compare `profileId` with the staff row's `id`, `active` and `role`. See [session and revisions](#session-and-revisions) for conflict handling.

## Where to connect each feature

Each Angular service next to its feature owns the HTTP paths, verbs and payloads for that area. To wire up a patients controller, open [patients.api.ts](../frontend/src/app/features/patients/patients.api.ts). Its `listPatients`, `create`, `update`, `remove` and `restore` methods correspond to the operations below. The shared [API client](../frontend/src/app/core/api/api-client.ts) supplies the base URL, revision headers and HTTP transport. The store calls the appropriate feature method when a form is submitted.

All paths in these tables are relative to `/api`. Every list GET returns a JSON array. Read permissions apply to nested fields as well as records. For listings outside the employee's visibility, return an empty array so the shared dashboard, search and reports can initialize. Authorize each write separately on the server.

| Service | List GET paths | Write paths |
| --- | --- | --- |
| [Clinic pay structure](../frontend/src/app/core/api/session.api.ts) | Read `doctorCommissions` from `/me` | PUT `/settings/doctor-commissions` with `{"enabled":false}` for fixed salary or `{"enabled":true}` for commission. |
| [Patients](../frontend/src/app/features/patients/patients.api.ts) | `/patients`, `/medical-history`, `/clinical-notes`, `/tooth-findings` | POST `/patients`, PUT or DELETE `/patients/{id}`, POST `/patients/{id}/restore` or `/patients/{id}/findings`. See [medical history writes](../frontend/README.md#medical-history-and-patient-files). |
| [Appointments](../frontend/src/app/features/appointments/appointments.api.ts) | `/appointments`, `/waiting-list` | POST `/appointments`, PUT `/appointments/{id}`, POST `/waiting-list`. Booking a waiting entry includes `?waitingId={id}` on the appointment write. |
| [Treatment plans](../frontend/src/app/features/plans/plans.api.ts) | `/treatment-plans` | POST `/treatment-plans`, PUT `/treatment-plans/{id}`, POST `/treatment-plans/{id}/sessions` or `/treatment-plans/{id}/procedure-postings` |
| [Invoices](../frontend/src/app/features/billing/invoices.api.ts) | `/invoices` | POST `/invoices`, PUT or DELETE `/invoices/{id}`, POST `/invoices/{id}/restore` or `/invoices/{id}/payments`, PUT `/invoices/{id}/commission` or `/invoices/{id}/coverage` |
| [Insurance](../frontend/src/app/features/operations/insurance.api.ts) | `/insurance/providers`, `/insurance/policies`, `/insurance/claims` | POST to the collection to create. PUT to the collection followed by `/{id}` to update. |
| [Inventory](../frontend/src/app/features/operations/inventory.api.ts) | `/inventory/items` | POST `/inventory/items` or `/inventory/items/{id}/movements` |
| [Staff](../frontend/src/app/features/operations/staff.api.ts) | `/staff`, `/doctor-rates` | POST `/staff` or PUT `/staff/{id}`. The employee body can include a new `rate` effective on the given date. |
| [Laboratories](../frontend/src/app/features/laboratories/laboratories.api.ts) | `/laboratories`, `/lab-orders` | POST to either collection or PUT to its `/{id}`. DELETE `/lab-orders/{id}`; POST to its `/restore`, `/notes` or `/payments`; PUT to its `/status`, `/due-date` or `/cost`. A status correction includes `correction.expectedEventId` and `correction.restoreEventId`. |
| [Suppliers](../frontend/src/app/features/finance/suppliers.api.ts) | `/suppliers`, `/supplier-payments` | POST `/suppliers`, PUT `/suppliers/{id}`. A supplier payment settles a purchase invoice using the purchases service. |
| [Purchases and receiving](../frontend/src/app/features/finance/purchases.api.ts) | `/purchases`, `/purchase-receipts` | POST `/purchases`, `/purchases/{id}/receipts` or `/purchases/{id}/payments`. |
| [Clinic expenses](../frontend/src/app/features/finance/expenses.api.ts) | `/expenses`, `/expense-payments` | POST `/expenses` or `/expenses/{id}/payments`. |
| [Doctor accounts](../frontend/src/app/features/finance/doctors.api.ts) | `/doctor-earnings`, `/doctor-payments` | POST `/doctors/{id}/payments`. Invoice commission and procedure posting create earnings within their originating transactions. |

The patient, invoice and lab-order list endpoints also accept `?deleted=true` for the recycle bin. DELETE moves an eligible record into the bin. POST to its restore endpoint returns it to the active list.

## Dashboards, reports, search and alerts

These GET requests run when their view is in use. Filters go in query parameters; the client re-requests the view when the filter or session revision changes. The feature files linked below define the JSON response types. Serve only results visible to the authenticated employee, including search suggestions, alert counts and financial aggregates.

| Screen | GET path and query | Response |
| --- | --- | --- |
| [Clinic dashboard](../frontend/src/app/features/overview/overview.api.ts) | `/overview?date=YYYY-MM-DD` | Daily appointments ordered by start time, daily receipt buckets, totals, up to three pending claims and stock alerts, up to five upcoming lab deliveries, and outstanding obligations. Use integer fils for money. |
| [Finance overview](../frontend/src/app/features/finance/finance-overview.api.ts) | `/finance/overview?date=YYYY-MM-DD` | `summary` contains the financial totals, and `receipts` maps each date to an amount in fils and its payment rows. Both dashboard charts need buckets from the earlier of the selected week's or month's start through the selected date. |
| [Clinic, financial and laboratory reports](../frontend/src/app/features/operations/reports.api.ts) | `/reports?scope=clinic&start=YYYY-MM-DD&end=YYYY-MM-DD&language=en` | `{ "metrics": [], "sections": [] }`. Scope is `clinic`, `finance` or `laboratory`. Optional `kind` selects the financial report and `laboratoryId` filters a laboratory report. Each section has a title, column labels and rows. Use numeric JOD for displayed/exported monetary report cells. Print and Excel use the same result on screen. |
| [Workspace search](../frontend/src/app/features/search/search.api.ts) | `/search?q=maya&language=en` | Array of groups with `label`, `icon` and up to four `records` per group. Each result contains `title`, `detail`, an internal Angular route segment array `path`, and optional query `params`. Return an empty array for no matches. |
| [Header alerts](../frontend/src/app/features/alerts/alerts.api.ts) | `/alerts?date=YYYY-MM-DD` | Integer counts `labFollowUp`, `pendingClaims`, `lowStock` and `pendingVisits`. The header links each visible count to the corresponding filtered screen. |

The profile, order detail, invoice detail and patient chart screens share their feature's resource service and the authorized records held in memory. The [screen directory](features.md) maps every application route to its owning component. Language, appearance, printing and Excel file creation run in the browser.

## Session and revisions

The .NET service establishes a signed-in session before Angular opens. `GET /api/me` returns `{"profileId":"employee-1","doctorCommissions":true}` with a strong HTTP `ETag`, for example `"r41"`. The staff list must contain the corresponding active employee. The connected client currently loads the authorized lists at startup for forms, record details and cross-feature lookups.

The ETag identifies the revision of the clinic data visible to that session. Treat it as opaque and bind it to the employee, clinic and visibility scope. Each record list GET and record write carries the current revision in `If-Match`. Read the requested revision or reject it with 412. Compare the revision and commit all effects of a write in one database transaction, then return a successful response with the new strong ETag. The frontend uses this tag to re-read the affected lists and displays their canonical records. Return `Cache-Control: no-store` on private responses.

Use HTTP 401 for an expired session, 403 for a denied action, and 400 or 422 with a user-facing Problem Details `detail` for validation. On conflict (409 or 412), a lost response, or a failed read after a commit, the client asks for a reload before another save. Configure ASP.NET Core to issue and validate Angular's same-origin `XSRF-TOKEN` cookie and `X-XSRF-TOKEN` header alongside the HTTP-only session cookie.

### Clinic pay structure

The setting applies to everyone in one clinic. Only a clinic administrator can update it. The client sends the current `If-Match`, then verifies the setting and returned revision with a fresh `GET /api/me`. Omitting the boolean preserves the commission workflow for older servers.

While disabled, accept invoices and staff updates without commission fields. Skip new earnings and reject rate and payout updates on the server. Keep authorized historical transactions available for balances, existing invoice locks and net cash totals. Omit commission breakdowns from reports. Salaries use the regular expenses workflow.

## Create a patient

The form calls `ClinicStore.savePatient()`, which selects `PatientsApi.create()`. Angular sends this patient directly as JSON in `POST /api/patients` with `If-Match: "r41"`.

```json
{
  "id": "P-902863ef-bede-44c5-b959-6cb8a23b1de1",
  "name": "Test Patient", "phone": "0700000000", "email": "",
  "birthDate": "1995-04-20", "allergies": [],
  "medications": "", "history": "", "registered": "2026-12-02"
}
```

Validate the request, persist the supplied stable ID, and return 201 with the new `ETag: "r42"`. Angular then reads `GET /api/patients` using `If-Match: "r42"`. Editing the same patient uses PUT with their ID in the URL. Record writes may return an empty body. Use camelCase, string IDs, integer fils (1,000 fils per JOD) and YYYY-MM-DD date-only values. See [clinic types](../frontend/src/app/core/models.ts), [accounting types](../frontend/src/app/core/accounts.ts) and [laboratory types](../frontend/src/app/core/laboratory.ts).

## Operations that affect several records

Each user action sends one business write. Recording an insurer payment calls `POST /api/invoices/{id}/payments` with the payer, the applicable claim ID for insurer receipts, amount, method, date and request ID. The backend posts the payment and updates the claim in the same transaction. Similarly, the appointment endpoint consumes a linked waiting entry, the purchase receipt endpoint updates stock, and fitting a lab order adds a treatment-plan session. Derive permissions, audit authors, balances and earnings on the server. Preserve request IDs on payments and other operations that support retries.

## Attachments

| Operation | Request and response |
| --- | --- |
| List a patient's files | GET `/patients/{patientId}/files` returns metadata rows with `id`, `patientId`, `name`, `date`, nullable `historyId` and `size` in bytes. |
| Attach a patient file | POST `file` and optional `historyId` as multipart fields to the same path. Return 204 after storing and linking it. |
| Change a file link | PUT `{historyId, previousHistoryId}` to `/patients/{patientId}/files/{fileId}/history`. Check ownership and the previous link. A null target keeps the file as a general patient file. |
| Read a patient file | GET `/patients/{patientId}/files/{fileId}` returns the bytes. |
| Stage a laboratory file | POST a multipart field named `file` to `/lab-files`. Return 201 with `{"id":"file-123"}`. |
| Read a laboratory file | GET `/lab-files/{id}` returns the bytes. |

File transport is session-authorized separately from the revisioned record lists. Patient-file writes and staged uploads do not advance the record-list revision. Claim staged lab uploads atomically when their owning directory entry, order or note is saved. Check ownership and expire unclaimed files.

## First integration check

1. Start the API and Angular in connected mode with a signed-in test employee. Inspect `GET /api/me` and the authorized resource lists.
2. Add a fictional patient. Inspect the POST, reload the browser and find that patient. Edit, delete and restore the unused record.
3. Open two tabs at the same revision. Save in the first, then try saving in the second. Verify that the stale write is rejected.
4. Record a payment or book a waiting-list patient. Confirm there is one business write and the linked records agree after reloading.
5. Upload and download a patient attachment, then attach a file to a lab order and reopen it.

The [HTTP tests](../frontend/src/app/core/api/clinic-resources.spec.ts) exercise the client contract using simulated responses. Run the checks above against the team's .NET service before deploying.

## Inspect a SQL Server schema

The optional [Dental SQL Explorer](../output/Dental-SQL-Explorer.html) is a standalone HTML file with an Arabic interface. Open it from your clone in a browser. It reads table definitions locally without connecting to SQL Server or executing the script. It runs independently of Angular and the API.

Choose **لصق السكربت** (paste script), paste this example and select **عرض المخطط** (show diagram).

```sql
CREATE TABLE dbo.Patients (
    Id nvarchar(64) NOT NULL PRIMARY KEY
);

CREATE TABLE dbo.Appointments (
    Id nvarchar(64) NOT NULL PRIMARY KEY,
    PatientId nvarchar(64) NOT NULL,
    CONSTRAINT FK_Appointments_Patients
        FOREIGN KEY (PatientId) REFERENCES dbo.Patients (Id)
);
```

Expect two tables and one relationship from `Appointments.PatientId` to `Patients.Id`. This example illustrates the viewer. It omits the fields and constraints needed for a clinic database.

To inspect your own design, export a **Schema only** script with foreign keys enabled in SQL Server Management Studio. Choose **اختيار ملف SQL** (choose SQL file) and open the exported file. Keep database exports, patient data and connection strings out of Git.
