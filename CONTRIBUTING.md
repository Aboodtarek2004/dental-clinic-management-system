# Contributing to Dental Clinic OS

Start with the [setup guide](README.md) or the [Arabic quick start](README.ar.md). For the location of a route, business rule or translation, use the [frontend guide](frontend/README.md).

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

## Check the affected workflow

Run the tests once and build production assets from `frontend/`. The build also checks Angular templates and reports bundle-size warnings.

```sh
npm test -- --watch=false
npm run build
```

| If you changed | A useful manual check |
| --- | --- |
| Navigation or search | Switch between an administrator and a restricted role. Try the sidebar, a direct URL and a search result for the affected feature. |
| Layout or text | Try English and Arabic on desktop and at a phone width. Check keyboard focus, dialog labels and both appearances on the changed screen. |
| Scheduling | Book adjoining appointments and try an overlapping one for the same patient or dentist. Compare the calendar and the patient record. |
| Dental chart or treatment planning | Select a permanent or primary tooth. Open **Plan procedure** and confirm the same patient and FDI number appear in the editor. |
| Billing, claims or reports | Record a partial payment. Compare the invoice balance and dashboard receipts, then check how an insurer approval and payment affect the totals. |

Keep regression tests next to the behavior they cover in `*.spec.ts`. The project’s Prettier configuration supports Angular templates. To format an edited file, use the local tool, for example `npx prettier --write src/app/features/overview/overview.html`.

## Open a pull request

1. Review `git diff` and `git status`. Stage the intended source, test and documentation changes, then commit them with a message that names the behavior you changed.
2. Run `git push -u origin HEAD` and open a pull request against `main`.
3. Tell the reviewer what changed, which demo profile and screen to use, and which checks passed. For visual changes, attach a screenshot with fictional data.

A reviewer can reproduce a scheduling change with a note like this.

> As Receptionist, book a 30-minute visit at 09:00. A second visit with the same dentist at 09:15 should show a conflict. A visit at 09:30 should save. I ran the booking tests and the production build.
