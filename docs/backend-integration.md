# Connect Angular to ASP.NET Core

The frontend has two build modes. From `frontend/`, run `npm start` for the browser demo or `npm run start:api` for the connected app. Both use `http://127.0.0.1:4201`. In API mode the development server forwards `/api/**` to `http://localhost:5080`. Set the target in [proxy.api.json](../frontend/proxy.api.json) to your ASP.NET Core listener and restart Angular. Use a trusted certificate if the target uses HTTPS.

For deployment, run `npm run build:api`, serve `dist/dental-clinic/browser/`, and route `/api/**` on the same origin to ASP.NET Core before the SPA fallback. The ordinary `npm run build` builds the demo. The connected build reads the workspace before routing and keeps clinic data in memory. Language and appearance are browser preferences. Existing demo records and files stay in the demo.

## Session and workspace

This is the contract implemented by the Angular client. The .NET team provides the endpoints and establishes a signed-in session before the user opens Angular. The frontend uses same-origin cookies. For mutating requests, Angular sends the value of the readable `XSRF-TOKEN` cookie in `X-XSRF-TOKEN`; configure the server to issue and validate the token separately from its HTTP-only authentication cookie. Return HTTP 401 for a missing session. Return JSON from API endpoints and send `Cache-Control: no-store` for clinic records and files.

| Method and path | Request | Successful response |
| --- | --- | --- |
| GET /api/workspace | Signed-in session | 200 with the workspace envelope below |
| PATCH /api/workspace | Revision and changed records | 200 with the complete, newly committed envelope |
| GET /api/patients/{patientId}/files | Signed-in session | 200 with an array of file metadata |
| POST /api/patients/{patientId}/files | Multipart form field `file` | 204 after the file is stored and linked to this patient |
| GET /api/patients/{patientId}/files/{id} | Signed-in session | 200 with the file bytes |
| POST /api/lab-files | Multipart form field `file` | 201 with `{"id":"file-123"}` for a staged upload |
| GET /api/lab-files/{id} | Signed-in session | 200 with the file bytes |

A minimal response for an empty clinic with one signed-in administrator follows. Set `profileId` from the authenticated identity and include the corresponding active staff record. The profile switcher works only in the demo.

```json
{
  "revision": "rev-1",
  "profileId": "employee-1",
  "data": {
    "staff": [{
      "id": "employee-1", "name": "Test Administrator",
      "role": "Clinic administrator", "active": true,
      "email": "", "start": "08:00", "end": "17:00"
    }],
    "patients": [], "appointments": [], "waiting": [], "findings": [], "notes": [],
    "plans": [], "invoices": [], "claims": [], "inventory": [], "providers": [],
    "policies": [], "laboratories": [], "labOrders": [], "suppliers": [], "purchases": [],
    "receipts": [], "supplierPayments": [], "expenses": [], "expensePayments": [],
    "rates": [], "earnings": [], "doctorPayments": []
  }
}
```

Use camelCase JSON, string IDs, integer fils (1,000 fils per JOD), and the exact role and status strings in the [clinic models](../frontend/src/app/core/models.ts), [accounts](../frontend/src/app/core/accounts.ts) and [laboratory models](../frontend/src/app/core/laboratory.ts). Preserve date-only values as YYYY-MM-DD. All listed arrays are required, including empty ones. Optionally include `data.removed` with arrays for soft-deleted patients, invoices and lab orders. Scope every collection and nested field to the authenticated employee and clinic. The current client loads the complete authorized view, so API-side pagination requires a frontend change.

## Commit an edit

Creating a patient produces a request like this. The client uses stable string IDs for linked records, including newly created records. Preserve those IDs in the response.

```json
{
  "revision": "rev-1",
  "changes": {
    "patients": {
      "upsert": [{
        "id": "P-902863ef-bede-44c5-b959-6cb8a23b1de1", "name": "Test Patient",
        "phone": "0700000000", "email": "", "birthDate": "1995-04-20",
        "dentistId": "", "allergies": "", "medications": "", "history": "",
        "registered": "2026-12-02"
      }],
      "deleteIds": []
    }
  }
}
```

Apply all named changes in one database transaction. Compare the opaque revision with the current revision inside that transaction. Reject a stale write with 409 or 412 and issue a new revision on success. The screen adopts the canonical records in the response. If a response is lost, the user reloads to check whether the server committed the edit before trying again.

- Ordinary collections send only new or updated rows in `upsert` and explicitly removed IDs in `deleteIds`. Omitted rows are untouched. Nested arrays such as invoice payments travel with their owning row. Return arrays in their intended display order.
- Soft deletion and restoration also use the literal keys `removed.patients`, `removed.invoices` and `removed.labOrders`. Moving an invoice to the recycle bin changes both collections in the same request.
- The `rates` key carries the full, ordered rate history visible to the caller. Preserve entries outside their scope. Multiple rates can have the same effective date and doctor.
- Treat the body as a proposed change. Authorize each affected record and field, derive audit authors from the session, and independently validate or calculate protected values such as payments, earnings and inventory movements. Hidden records and fields must survive a scoped update. Reject ID collisions and unauthorized inserts, edits or deletions.
- Use 400 or 422 with a user-facing Problem Details `detail` for validation, 403 for a denied action, and 401 when the session expires. Return a new workspace only after a successful commit. A 204 response is valid for a patient upload only, not a workspace write.

## Attachments

Patient metadata uses `{ "id": "file-1", "patientId": "P-1", "name": "scan.png", "date": "2026-12-02", "size": 12000 }`, with size in bytes. Authorize both the patient and requested file when serving bytes.

A lab upload is staged for the employee and clinic that uploaded it. The subsequent workspace PATCH links its ID to a lab directory entry or order. Claim those files atomically with that save. Expire unclaimed uploads on the server so failed saves cannot leave permanent orphan files. Check ownership and access on both linking and download.

## First integration check

1. Start the .NET API, establish a test employee session on the same origin and run `npm run start:api`.
2. Open the app and check that the first GET returns that employee and only their authorized records.
3. Add a fictional patient. Inspect the PATCH, refresh the page and confirm the persisted patient appears.
4. Open two tabs on the same revision. Save in one and make a second edit in the other. The server should reject the stale edit and the UI should ask for a reload.
5. Upload and download a patient attachment, then attach a file to a lab order and reopen it. Check the downloaded content with the original.

Angular's HTTP tests exercise the client contract with simulated responses. Live interoperability depends on running these checks against the team's API.
