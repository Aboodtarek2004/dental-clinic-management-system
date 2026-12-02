# Contributing to Dental Clinic OS

Start with the [setup guide](README.md). Use the [feature guide](docs/features.md) to find a screen, the [frontend guide](frontend/README.md) to follow its Angular code, and the [data guide](docs/data-and-workflows.md) to see which other screens depend on a change.

## Start a change

From the repository root, update your local copy of `main` and create a short-lived branch. For example, a change to appointment filters could start with these commands.

```sh
git switch main
git pull --ff-only
git switch -c feature/appointment-filters
cd frontend
npm ci
npm start
```

Keep a pull request focused on one change that a teammate can try. When you intentionally update dependencies, include both `frontend/package.json` and the corresponding `frontend/package-lock.json` changes.

## Where to make a change

| A teammate asks for… | Implementation and review |
| --- | --- |
| A new field in a booking | Start with the appointment editor's form and template. If it survives a reload, update the `Appointment` model and handle existing visits without the field. Add a seed value where appropriate. See [booking from click to calendar](frontend/README.md#follow-an-appointment-from-click-to-calendar). |
| A change to a shared control | Find callers by searching for its selector, such as `ui-patient-picker`. Check the booking and policy forms after updating its inputs, outputs or keyboard interactions. |
| A change to server-backed data | Update the [API contract](docs/backend-integration.md), [feature service](docs/backend-integration.md#where-to-connect-each-feature) and [contract tests](frontend/src/app/core/api/clinic-resources.spec.ts) together. Patient and lab file endpoints belong to their respective feature services. |
| A page or a role change | Locate the standalone component in `features/`. Check the [router](frontend/src/app/app.routes.ts), [role navigation](frontend/src/app/core/navigation.ts), direct URLs, relevant store filters and [workspace search](frontend/src/app/ui/workspace-search.ts). Keep the [feature guide](docs/features.md) in sync with the entry point. |
| A new label or report column | Add user-facing text to the relevant [Arabic message catalog](frontend/src/app/core/i18n). Keep the stored status or ID stable. For reports, follow the same filtered sections through the [screen](frontend/src/app/features/operations/reports.ts) and [Excel export](frontend/src/app/features/operations/report-workbook.ts). |

## Check the affected workflow

Run the tests once and build production assets from `frontend/`. The build also checks Angular templates and reports bundle-size warnings.

```sh
npm test -- --watch=false
npm run build
npm run build:api
```

| If you changed | A useful manual check |
| --- | --- |
| API requests or persistence | Run the [integration checks](docs/backend-integration.md#first-integration-check) with a signed-in test employee. In the PR, distinguish checks against a running API from simulated HTTP responses. |
| Navigation or search | Switch between an administrator and a restricted role. Try the sidebar, a direct URL and a search result for the affected feature. |
| Layout or text | Try English and Arabic on desktop and at a phone width. Check keyboard focus, dialog labels and both appearances on the changed screen. |
| Scheduling | Book adjoining appointments and try an overlapping one for the same patient or dentist. Compare the calendar and the patient record. |
| Dental chart or treatment planning | Select a permanent or primary tooth. Open **Plan procedure** and confirm the same patient and FDI number appear in the editor. |
| Billing, claims or reports | Record a partial payment. Compare the invoice balance and dashboard receipts, then check how an insurer approval and payment affect the totals. |
| Laboratory tracking or finance | Record a lab cost and a partial payment. Compare the order, lab profile and Finance balance. Mark a delivered order fitted and check its treatment-plan session. |
| Stock, purchases or suppliers | Receive part of a purchase, then pay part of the invoice. Compare the delivered quantity, stock movement and supplier balance after each action. |
| Doctor compensation | Complete a procedure with invoice terms, check the earning in Finance, and record a partial payout. Compare a percentage with its equivalent fixed amount on separate demo invoices. |
| Record corrections | Try removing an unused record, restoring it, then attempting the same removal with a linked record or payment present. Verify the message and the linked history. |

Keep regression tests next to the behavior they cover in `*.spec.ts`. The project’s Prettier configuration supports Angular templates. To format an edited file, use the local tool, for example `npx prettier --write src/app/features/overview/overview.html`.

For a smaller feedback loop while editing the calendar, run the booking suite from `frontend/`.

```sh
npm test -- --watch=false --include=src/app/features/appointments/appointments.spec.ts
```

The [clinic store suite](frontend/src/app/core/clinic-store.spec.ts) exercises state changes and business rules. The [finance page suite](frontend/src/app/features/finance/account-pages.spec.ts) exercises routed components and form submissions. The [language suite](frontend/src/app/core/i18n/language.spec.ts) checks bilingual input, formatting behavior and chart orientation.

## Open a pull request

1. Review `git diff` and `git status`. Stage the intended source, test and documentation changes, then commit them with a message that names the behavior you changed.
2. Run `git push -u origin HEAD` and open a pull request against `main`.
3. Tell the reviewer what changed, which demo profile and screen to use, and which checks passed. For visual changes, attach a screenshot with fictional data.

A reviewer can reproduce a scheduling change with a note like this.

> As Receptionist, book a 30-minute visit at 09:00. A second visit with the same dentist at 09:15 should show a conflict. A visit at 09:30 should save. I ran the booking tests and the production build.
