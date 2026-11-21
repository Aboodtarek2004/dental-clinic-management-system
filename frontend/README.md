# Frontend developer guide

The app in this directory uses Angular 22 standalone components, Angular Router, TypeScript and signals. For cloning instructions, screenshots and a first-use walkthrough, see the [project README](../README.md) or [الدليل العربي](../README.ar.md).

## Local commands

Run these from `frontend/`. The verified toolchain is Node.js 26.13.0 with npm 11.6.2.

| Command | Result |
| --- | --- |
| `npm ci` | Installs the dependency versions in `package-lock.json` |
| `npm start` | Starts the local app at `http://127.0.0.1:4201` with live reload |
| `npm start -- --port 4202` | Starts a second instance if port 4201 is occupied |
| `npm test` | Runs the Angular unit-test builder with Vitest for local development |
| `npm test -- --watch=false` | Runs the suite once and returns an exit code |
| `npm run build` | Compiles the production app to `dist/dental-clinic/browser/` |

## Find the right code

| Work area | Start here |
| --- | --- |
| App shell, navigation and profile switching | [App component](src/app/app.ts), [routes and guards](src/app/app.routes.ts), [navigation by role](src/app/core/navigation.ts) |
| Dashboard and revenue charts | [Overview](src/app/features/overview/overview.ts), [payment series](src/app/features/overview/revenue-series.ts) |
| Calendar, waiting list and booking | [Appointment screens](src/app/features/appointments), [scheduling rules](src/app/core/scheduling.ts) |
| Patient records and files | [Patient record](src/app/features/patients/patient-record.ts), [dental chart](src/app/features/patients/dental-chart.ts), [file storage](src/app/features/patients/files.ts) |
| Treatment, invoicing and clinic operations | [Plans](src/app/features/plans), [billing](src/app/features/billing), [insurance, inventory, reports and staff](src/app/features/operations) |
| State, demo records and ledger calculations | [Models](src/app/core/models.ts), [ClinicStore](src/app/core/clinic-store.ts), [seed data](src/app/core/seed.ts), [financial calculations](src/app/core/finance.ts) |
| Shared controls, language and appearance | [UI components](src/app/ui), [language service](src/app/core/i18n/language.ts), [Arabic messages](src/app/core/i18n/arabic.ts), [appearance service](src/app/core/appearance.ts), [styles](src/styles.css) |

## Trace a change through the app

**Appointments.** The calendar is at `/appointments`. The booking editor submits through `ClinicStore.saveAppointment()`. The store validates dentist working hours and overlaps for both dentist and patient before committing. A waiting-list entry is removed as part of a successful booking. Use local calendar dates in `YYYY-MM-DD` format and 24-hour start times. The [store tests](src/app/core/clinic-store.spec.ts) cover conflicts, adjoining slots and waiting-list behavior.

**Dental chart and plans.** The sidebar patient picker opens `/patients/:id?section=chart`. In the interactive two-dimensional chart, each finding belongs to a patient and an FDI tooth number. **Plan procedure** passes the same identifiers into the plan editor. The chart keeps its anatomical orientation in both languages. See the [dental-chart tests](src/app/features/patients/dental-chart.spec.ts) and [language tests](src/app/core/i18n/language.spec.ts).

**Billing.** Monetary values in the model are integer fils, with 1,000 fils per Jordanian dinar. Convert at form and display boundaries. Use `balances()` to calculate patient and insurer balances. `ClinicStore.recordPayment()` accepts a request ID so retries can preserve a single receipt. Dashboard revenue and reports read recorded payments. Insurer approval affects the payable claim amount, and recording the insurer’s payment contributes to receipts. The [dashboard series tests](src/app/features/overview/revenue-series.spec.ts) cover receipt order and date-range totals.

## Browser data and integration points

| Location | Contents and lifetime |
| --- | --- |
| Local storage, `dental-clinic-os.v1` | Saved seed date and changed record collections for this web origin. Other open tabs on the same origin can receive record updates. |
| Session storage, `dental-profile` | Selected demo employee for the tab’s session |
| Local storage, `dental-clinic.language` | Language preference across staff profiles in this browser |
| Local storage, `dental-clinic.appearance.<staff-id>` | Classic blue or Ice blue for one staff profile on this browser |
| IndexedDB, `dental-clinic-files`, store `files` | Attachment blobs and metadata indexed by patient ID |

A fresh browser profile gives a teammate a separate set of fictional records. The dashboard date can be changed to inspect earlier payments or appointments. Patient balances and stock alerts represent the current saved state.

For a shared clinic deployment, an API would own authentication, per-record authorization, durable storage and payment transactions. The main integration points are the store’s read/write methods and the attachment functions in `files.ts`. Booking conflicts, idempotent payment retries and claim updates also need server-side enforcement across staff sessions.

## Extend the interface

- Add a lazily loaded screen in [app.routes.ts](src/app/app.routes.ts). Add its permitted roles to [navigation.ts](src/app/core/navigation.ts). The route guard reads that same list.
- Add the English message key and its Arabic translation in [arabic.ts](src/app/core/i18n/arabic.ts). Render fixed labels with `i18n.t()` and use the language service to format numbers, dates and currency. Keep identifiers, saved enum values and user-entered notes stable when switching languages.
- Use CSS logical properties for spacing and alignment. Define reusable appearance colors in [styles.css](src/styles.css). Large features load on navigation, the Arabic catalog loads on demand, and the Excel writer loads on export. The production size budgets are in [angular.json](angular.json).
