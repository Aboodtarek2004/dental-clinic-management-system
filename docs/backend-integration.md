# Connect Angular to ASP.NET Core

The frontend has two build modes. From `frontend/`, run `npm start` for the browser demo or `npm run start:api` for the connected app. Both use `http://127.0.0.1:4201`. In API mode the development server forwards `/api/**` to `http://localhost:5080`. Set the target in [proxy.api.json](../frontend/proxy.api.json) to your ASP.NET Core listener and restart Angular. Use a trusted certificate if the target uses HTTPS.

For deployment, run `npm run build:api`, serve `dist/dental-clinic/browser/`, and route `/api/**` on the same origin to ASP.NET Core before the SPA fallback. The ordinary `npm run build` builds the demo. The connected build reads the workspace before routing and keeps clinic data in memory. Language and appearance are browser preferences. Existing demo records and files stay in the demo.

## Where to connect each feature

Each Angular service next to its feature owns the HTTP paths, verbs and payloads for that area. To wire up a patients controller, open [patients.api.ts](../frontend/src/app/features/patients/patients.api.ts). Its `listPatients`, `create`, `update`, `remove` and `restore` methods correspond to the operations below. The shared [API client](../frontend/src/app/core/api/api-client.ts) supplies the base URL, revision headers and HTTP transport. The store calls the appropriate feature method when a form is submitted.

All paths in these tables are relative to `/api`. Every list GET returns a JSON array. Read permissions apply to nested fields as well as records. For listings outside the employee's visibility, return an empty array so the shared dashboard, search and reports can initialize. Authorize each write separately on the server.

| Service | List GET paths | Write paths |
| --- | --- | --- |
| [Patients](../frontend/src/app/features/patients/patients.api.ts) | `/patients`, `/clinical-notes`, `/tooth-findings` | POST `/patients`, PUT or DELETE `/patients/{id}`, POST `/patients/{id}/restore`, `/patients/{id}/notes` or `/patients/{id}/findings` |
| [Appointments](../frontend/src/app/features/appointments/appointments.api.ts) | `/appointments`, `/waiting-list` | POST `/appointments`, PUT `/appointments/{id}`, POST `/waiting-list`. Booking a waiting entry includes `?waitingId={id}` on the appointment write. |
| [Treatment plans](../frontend/src/app/features/plans/plans.api.ts) | `/treatment-plans` | POST `/treatment-plans`, PUT `/treatment-plans/{id}`, POST `/treatment-plans/{id}/sessions` or `/treatment-plans/{id}/procedure-postings` |
| [Invoices](../frontend/src/app/features/billing/invoices.api.ts) | `/invoices` | POST `/invoices`, PUT or DELETE `/invoices/{id}`, POST `/invoices/{id}/restore` or `/invoices/{id}/payments`, PUT `/invoices/{id}/commission` or `/invoices/{id}/coverage` |
| [Insurance](../frontend/src/app/features/operations/insurance.api.ts) | `/insurance/providers`, `/insurance/policies`, `/insurance/claims` | POST to the collection to create. PUT to the collection followed by `/{id}` to update. |
| [Inventory](../frontend/src/app/features/operations/inventory.api.ts) | `/inventory/items` | POST `/inventory/items` or `/inventory/items/{id}/movements` |
| [Staff](../frontend/src/app/features/operations/staff.api.ts) | `/staff`, `/doctor-rates` | POST `/staff` or PUT `/staff/{id}`. The employee body can include a new `rate` effective on the given date. |
| [Laboratories](../frontend/src/app/features/laboratories/laboratories.api.ts) | `/laboratories`, `/lab-orders` | POST to either collection or PUT to its `/{id}`. DELETE `/lab-orders/{id}`; POST to its `/restore`, `/notes` or `/payments`; PUT to its `/status`, `/due-date` or `/cost`. |
| [Finance](../frontend/src/app/features/finance/finance.api.ts) | `/suppliers`, `/purchases`, `/purchase-receipts`, `/expenses`, `/supplier-payments`, `/expense-payments`, `/doctor-payments`, `/doctor-earnings` | POST suppliers, purchases or expenses. PUT `/suppliers/{id}` to edit. POST `/purchases/{id}/receipts` for stock received. POST payments to `/purchases/{id}/payments`, `/expenses/{id}/payments` or `/doctors/{id}/payments`. |

The patient, invoice and lab-order list endpoints also accept `?deleted=true` for the recycle bin. DELETE moves an eligible record into the bin. POST to its restore endpoint returns it to the active list.

## Session and revisions

The .NET service establishes a signed-in session before Angular opens. `GET /api/me` returns `{"profileId":"employee-1"}` with a strong HTTP `ETag`, for example `"r41"`. The staff list must contain the corresponding active employee. The connected client currently loads the authorized lists at startup because the dashboard, reports and header search combine records from several features.

The ETag identifies the revision of the clinic data visible to that session. Treat it as opaque and bind it to the employee, clinic and visibility scope. Each record list GET and record write carries the current revision in `If-Match`. Read the requested revision or reject it with 412. Compare the revision and commit all effects of a write in one database transaction, then return a successful response with the new strong ETag. The frontend uses this tag to re-read the affected lists and displays their canonical records. Return `Cache-Control: no-store` on private responses.

Use HTTP 401 for an expired session, 403 for a denied action, and 400 or 422 with a user-facing Problem Details `detail` for validation. On conflict (409 or 412), a lost response, or a failed read after a commit, the client asks for a reload before another save. Configure ASP.NET Core to issue and validate Angular's same-origin `XSRF-TOKEN` cookie and `X-XSRF-TOKEN` header alongside the HTTP-only session cookie.

## Example: create a patient

The form calls `ClinicStore.savePatient()`, which selects `PatientsApi.create()`. Angular sends this patient directly as JSON in `POST /api/patients` with `If-Match: "r41"`.

```json
{
  "id": "P-902863ef-bede-44c5-b959-6cb8a23b1de1",
  "name": "Test Patient", "phone": "0700000000", "email": "",
  "birthDate": "1995-04-20", "dentistId": "", "allergies": "",
  "medications": "", "history": "", "registered": "2026-12-02"
}
```

Validate the request, persist the supplied stable ID, and return 201 with the new `ETag: "r42"`. Angular then reads `GET /api/patients` using `If-Match: "r42"`. Editing the same patient uses PUT with their ID in the URL. Record writes may return an empty body. Use camelCase, string IDs, integer fils (1,000 fils per JOD) and YYYY-MM-DD date-only values. See [clinic types](../frontend/src/app/core/models.ts), [accounting types](../frontend/src/app/core/accounts.ts) and [laboratory types](../frontend/src/app/core/laboratory.ts).

## Operations that affect several records

Each user action sends one business write. Recording an insurer payment calls `POST /api/invoices/{id}/payments` with the payer, amount, method, date and request ID. The backend posts the payment and updates the claim in the same transaction. Similarly, the appointment endpoint consumes a linked waiting entry, the purchase receipt endpoint updates stock, and fitting a lab order adds a treatment-plan session. Derive permissions, audit authors, balances and earnings on the server. Preserve request IDs on payments and other operations that support retries.

## Attachments

| Operation | Request and response |
| --- | --- |
| List a patient's files | GET `/patients/{patientId}/files` returns metadata rows with `id`, `patientId`, `name`, `date` and `size` in bytes. |
| Attach a patient file | POST a multipart field named `file` to the same path. Return 204 after storing and linking it. |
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
