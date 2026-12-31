# Session reviews in Dental Clinic OS V2

This is the frontend contract. The API and database are maintained separately.

## Try the workflow

Open the sample clinic as administrator. Go to Reports → Patient reviews → Review form to change the questionnaire. The preview accepts ratings but cannot save a response. Use the drag handle or the move buttons. Enter the prompt in either or both languages. A missing translation falls back to the supplied language.

In Treatment plans, open PL-0106 and choose an unrated entry in Session history. The same action is available on its completed appointment. Select **Generate session review QR code**. In the local build the test QR encodes only a generic scan confirmation in the interface language. It contains no patient or session information, URL or token. Choose **Try the patient form** on the same computer to complete the offline trial. The trial lasts 30 minutes and uses local demo data, with a separate storage key per workspace. Only the sample clinic starts with example responses. Local demo role switching is for demonstration only.

In the connected build the QR contains the validated URL issued by the clinic server. Failed requests never fall back to the test QR. Both builds render the image locally on demand.

The administrator can also open a patient's reviews from the Treatment plans tab in their record. Click a dentist in the report for their question breakdown. The full list is paged independently of the summary.

## Deployment

Build the connected frontend with `npm run build:api`. Serve the Angular entry document for direct navigation to `/review` on the patient-accessible HTTPS origin, including refreshes. Exempt that document, the required static assets and the two public POSTs from staff sign-in redirects. Keep the staff API authenticated. The desktop demo uses an internal WebView origin which is inaccessible to phones.

The link returned on issuance has the form `https://clinic.example/review#<base64url>`. Its origin defaults to the current HTTPS origin. A deployment with separate staff and patient hosts must configure the trusted patient origin through `REVIEW_ORIGIN` in the staff build and route the public API on the patient host. Never derive this allowlist from the response. The client accepts an unpadded base64url fragment of 22–512 characters and removes it with replaceState before loading the public module. Only the opaque token goes into the fragment. Reloading a scrubbed address requires rescanning.

The public entry initializes language and an isolated HTTP client. It does not initialize the staff store, router, credentials, or staff interceptors. Keep third-party scripts, analytics, redirects and request-body logging off this page and API. Return private responses with `Cache-Control: no-store`. An optional logo is a local asset at `/clinic-logos/<name>.png`, `.jpg` or `.webp` with an alphanumeric, hyphen or underscore basename.

## Data contracts

Paths below are relative to `/api`. See [review-models.ts](src/app/features/reviews/review-models.ts) for the exact JSON fields. Serialize identifiers as strings, calendar dates as YYYY-MM-DD, and instants as ISO 8601 with an offset. Check user, clinic, session and dentist access on the server for every staff request.

| Method and path | Request | Response |
| --- | --- | --- |
| GET /review-form | Admin | `{settings,defaults}` and a strong ETag for this form |
| PUT /review-form | Admin, If-Match, ordered settings | 204 after atomic save, 412 on a stale version |
| GET /session-reviews/status?planId=… | Authorized staff | `ReviewStatus[]` for all plan sessions, including new and ineligible states |
| POST /plan-sessions/{sessionId}/review-link | Authorized staff, empty object | `{url,expiresAt}` from server issuance |
| POST /plan-sessions/{sessionId}/review-link/regenerate | Authorized staff, empty object | Revoke the old invitation and issue a replacement for an unrated session |
| POST /public/session-reviews/form | `{token}` | `PublicForm` with the original ordered questions and minimal context |
| POST /public/session-reviews | `{token,answers:[{questionId,rating}],comment?}` | 204 on acceptance |
| POST /session-reviews/search | Admin, `ReviewQuery` | `ReviewPage` with a page of items and the total matching count |
| POST /patients/{patientId}/session-reviews/search | Admin, scoped `ReviewQuery` | `ReviewPage` for this patient |
| POST /session-reviews/statistics | Admin, `ReviewFilters` | `ReviewStats` over the entire matching set |
| GET /session-reviews/{reviewId} | Admin | `ReviewDetail` including the original snapshot, answers and comment |

### Ownership and lifecycle

- Reception can read treatment plans, schedule sessions and issue invitations. Dentists are scoped to their own plans. The administrator also controls treatment edits, form settings and review reports. No role can change a submitted review. Return reviewId and average only to administrators. Never return the existing token from a status request.
- A single form PUT handles additions (no id), changes, active and required flags, archive, deletion by omission of unused questions, and one-based displayOrder. The server assigns identities and marks referenced questions as used. Reject or archive a removal that would affect history. Reject zero active questions. A null limit means all active questions. The first N active prompts in order are shown. On issue, freeze both texts, ids, order, required flags and comment policy, even if the form is changed before the patient submits.
- Use a unique cryptographically random token generated by the backend. Store its SHA-256 hash, session id, timestamps and frozen form reference. Check eligibility against the actual completed PlanSession and derive patient and doctor from the server. Enforce expiry, revocation, rate limits, one review per session and atomic consumption with the insert of all answers. A bearer invitation is scoped to that review and does not verify identity.
- Validate unique answers against the frozen form, including all required prompts, integer scores 1–5, and optional comments of at most 500 characters when enabled. The UI requires at least one score even on an entirely optional form. The patient never supplies patient, dentist or session ids. Return 400/404 for invalid invitations, 409 for an already reviewed session, 410 for expiry, 422 for invalid answers and 429 for throttling. Retryable errors keep the current responses.
- Read status on session display and manual refresh. No polling. After closing the dialog, a new code requires an explicit replacement because the original URL is not persisted.

### Aggregates

Filter on inclusive session dates, patient name or id, and dentist. Search names stay in the POST body. Sort by submission time or session average with stable tie-breaking. Pages start at 1. Review rows omit comment bodies and snapshots until details are opened.

Use the unrounded mean of answered questions for each session. Skipped questions do not contribute. A session has equal weight in the overall, dentist and date averages. Low is below 3, middle is 3 to under 4, and high is 4 or more. Distribution contains five counts of individual answers, ordered from 1 to 5. Group question scores by original id and wording. Count eligible sessions even without invitations. Return a null eligible count when filtering by answers or comments. Empty averages and response rates with no denominator are unavailable.

Set mixedForms when the frozen prompts, their order, required flags or comment policy differ. The UI suppresses comparisons across mixed forms. A trend needs at least two observed dates. Dentist comparison bars require two dentists with at least two reviews each. Individual counts remain visible.

## Dependencies and verification

QR encoding uses [Project Nayuki QR Code generator v1.8.0](https://github.com/nayuki/QR-Code-generator/blob/v1.8.0/typescript-javascript/qrcodegen.ts) under the MIT license. The vendored TypeScript source adds module exports to the upstream namespaces. It loads on demand, encodes the server URL locally, and produces SVG with a four-module quiet zone. Its license is distributed in `public/qrcodegen-LICENSE.txt`. Charts reuse the existing plot components. No extra runtime package or QR service is required.

Run `npm test -- --watch=false` for the full suite. The review tests cover the isolated public page, HTTP contracts with Angular's test backend, the local workflow, permissions, reports, data validation and snapshot preservation. Confirm live phone scans, authenticated role enforcement, token invalidation, concurrent submissions and rate limits against the deployed backend before clinical use.
