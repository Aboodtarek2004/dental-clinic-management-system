# Feature and route guide

Find the workspace your teammate sees, then open its page component. The adjacent HTML file contains the layout and button bindings. In a URL below, replace `:id` with the corresponding patient, invoice, order or laboratory ID.

The [route table](../frontend/src/app/app.routes.ts) selects the component. The [navigation table](../frontend/src/app/core/navigation.ts) assigns roles to each top-level area. A restricted URL redirects to the first workspace available to that profile. The administrator can open every area.

For each screen's server paths and Angular API file, see the [feature endpoint directory](backend-integration.md#where-to-connect-each-feature) and [dashboard, reports, search and alerts](backend-integration.md#dashboards-reports-search-and-alerts).

## Front desk and clinical care

| Screen and URL | What the team can do | Other roles with access | Start in the code |
| --- | --- | --- | --- |
| Dashboard · `/overview` | Pick a day, review appointments and collections, check alerts and open related records. | None | [Overview](../frontend/src/app/features/overview/overview.ts) |
| Appointments · `/appointments` | Book from the calendar or waiting list, group by room or dentist, record patient entry and exit, undo an accidental start, and review past visits in History. Dentists see their own visits. | Dentist, Receptionist | [Calendar](../frontend/src/app/features/appointments/appointments.ts) · [Booking form](../frontend/src/app/features/appointments/appointment-editor.ts) |
| Patients · `/patients` | Search patients, open a record, and register a patient with an intake profile. Dentists see patients linked through visits, plans or waiting entries. | Dentist, Receptionist | [Directory](../frontend/src/app/features/patients/patients.ts) · [Patient form](../frontend/src/app/features/patients/patient-editor.ts) |
| Patient record · `/patients/:id` | Review a patient's history. Clinical profiles can record allergies and notes and open the chart, plans, lab orders and files. Reception opens the overview tab. | Dentist, Receptionist | [Patient record](../frontend/src/app/features/patients/patient-record.ts) · [Files](../frontend/src/app/features/patients/files.ts) |
| Dental chart · `/patients/:id?section=chart` | Choose a permanent or primary tooth, record one of 15 problems with an optional surface, and carry the selected FDI tooth number into a plan. The sidebar shortcut first asks which patient to open. | Dentist | [Chart workflow](../frontend/src/app/features/patients/dental-chart.ts) · [Shared tooth chart](../frontend/src/app/ui/tooth-chart.ts) |
| Treatment plans · `/plans` | Create general or tooth-specific procedures, book a plan session, and record completed procedures and notes at checkout. An estimated session count allows additional visits. Administrators can open billing for a plan. | Dentist | [Plans](../frontend/src/app/features/plans/plans.ts) · [Procedure posting](../frontend/src/app/features/plans/procedure-posting.ts) |

## Laboratories

| Screen and URL | What the team can do | Other roles with access | Start in the code |
| --- | --- | --- | --- |
| Orders and directory · `/laboratories` | Filter by status or deadline and advance orders from the table. Switch to the directory to find labs and the services they offer. | Dentist, Receptionist, Accountant | [Laboratories](../frontend/src/app/features/laboratories/laboratories.ts) |
| Order editor · `/laboratories/orders/new`, `/laboratories/orders/:id/edit` | Link a patient, plan and lab. Specify teeth, work type, material and due date. | Dentist | [Order editor](../frontend/src/app/features/laboratories/order-editor.ts) |
| Order detail · `/laboratories/orders/:id` | Track history, deliveries, revisions and fitting. Finance profiles can update costs and record payments. | Dentist, Receptionist, Accountant | [Order detail](../frontend/src/app/features/laboratories/order-detail.ts) · [Order actions](../frontend/src/app/features/laboratories/order-action.ts) |
| Lab profile · `/laboratories/directory/:id` | Review contact details, services and related orders. Finance profiles can follow the lab's outstanding balance. | Dentist, Receptionist, Accountant | [Laboratory profile](../frontend/src/app/features/laboratories/laboratory-profile.ts) |

Dentists see orders linked to their own plans. Reception can maintain the lab directory and advance delivery stages. Clinical profiles handle revisions and fitting. The accountant can open orders for financial work. The allowed next stages are defined in [laboratory.ts](../frontend/src/app/core/laboratory.ts).

## Patient billing and insurance

Both areas are available to the administrator and accountant.

| Screen and URL | What the team can do | Start in the code |
| --- | --- | --- |
| Billing · `/billing` | Issue a standalone invoice or bill an existing treatment plan. In commission mode, set the treating doctor and the invoice's terms. | [Billing list](../frontend/src/app/features/billing/billing.ts) · [Invoice editor](../frontend/src/app/features/billing/invoice-editor.ts) |
| Invoice · `/billing/:id` | Review charges, patient and per-insurer shares, receipts and doctor commission. Add insurance after issue or correct an eligible invoice. | [Invoice detail](../frontend/src/app/features/billing/invoice-detail.ts) · [Correction rules](../frontend/src/app/core/record-corrections.ts) |
| Insurance · `/insurance` | Use multiple policies on one invoice. Track approvals and payments for each claim separately. | [Claims](../frontend/src/app/features/operations/insurance.ts) · [Policies and providers](../frontend/src/app/features/operations/coverage.ts) |

## Inventory, finance and administration

Inventory routes and Staff are administrator-only. The administrator and accountant can open Finance and Reports. A supplier balance and a financial report each have an entry point in Finance even though related pages appear elsewhere in the menu.

| Screen and URL | What the team can do | Start in the code |
| --- | --- | --- |
| Materials and movements · `/inventory`, `/inventory/movements` | Manage material quantities, batches, expiry and minimum levels. Review movements and record stock changes. | [Inventory](../frontend/src/app/features/operations/inventory.ts) · [Stock calculations](../frontend/src/app/core/inventory-accounting.ts) |
| Purchases · `/inventory/purchases` | Enter a supplier invoice, receive a full or partial delivery, and track unpaid amounts. | [Purchases](../frontend/src/app/features/finance/purchases.ts) · [Purchase and receipt forms](../frontend/src/app/features/finance/purchase-dialog.ts) |
| Supplier accounts · `/inventory/suppliers`, `/inventory/payments`, `/finance/supplier-balances` | Look up the supplier ledger and payments against purchase invoices. The route selects the inventory, payments or finance view of the same component. | [Suppliers](../frontend/src/app/features/finance/suppliers.ts) |
| Finance overview · `/finance` | Reconcile invoiced revenue, actual cash receipts, costs, cash outflows and unpaid balances. Includes labs, suppliers, doctors and clinic expenses. | [Finance overview](../frontend/src/app/features/finance/finance-overview.ts) · [Financial summary](../frontend/src/app/core/accounts.ts) |
| Clinic expenses · `/finance/expenses` | Record an operating bill, its due date and each payment against it. | [Expenses](../frontend/src/app/features/finance/expenses.ts) |
| Doctor accounts · `/finance/compensation`, `/finance/doctor-payments` | In commission mode, inspect earnings and adjustments by doctor, record payouts and see the remaining balance. | [Doctor accounts](../frontend/src/app/features/finance/doctors.ts) |
| Reports · `/reports`, `/finance/reports` | Choose a day, week or month, inspect clinic, laboratory or financial activity, and export the selected report to Excel. The finance route selects the financial view. | [Reports](../frontend/src/app/features/operations/reports.ts) · [Workbook export](../frontend/src/app/features/operations/report-workbook.ts) |
| Staff · `/staff` | Manage roles, active status and working hours. Administrators can select fixed salary or invoice commission for the clinic. Suggested rates appear in commission mode. A change to working hours checks affected future appointments. | [Staff](../frontend/src/app/features/operations/staff.ts) |

For examples of what should change after a booking, lab payment or goods receipt, see the [data and workflow guide](data-and-workflows.md) and the [worked purchase example](../frontend/README.md#follow-a-purchase-from-form-to-dashboard).
