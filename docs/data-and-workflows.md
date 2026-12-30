# Data and workflow guide

When two screens disagree, first identify the record and the event each screen counts. A patient invoice, a payment received from a patient, a lab bill and a payment made to a lab all affect different figures. The browser holds these records in one typed state object, [ClinicData](../frontend/src/app/core/models.ts), which includes the [finance collections](../frontend/src/app/core/accounts.ts).

## How the records connect

| Start with | Follow these fields | What they explain |
| --- | --- | --- |
| Patient and staff | Appointments, waiting entries and plans carry `patientId` and `dentistId`. Findings and clinical notes carry `patientId`. | Visits also carry a `roomId`. The calendar groups visits by room or dentist. The patient record collects history across visits. A finding also identifies the tooth by its FDI number. |
| Treatment plan | `Plan.procedures` holds treatment lines and fees. `Plan.sessions` holds progress notes and links completed visits by `appointmentId`. A procedure can have `tooth: null`. Its `completedSessionId` identifies the session in which it was finished. A plan-linked invoice carries `planId`. | A plan can be billed once. An invoice can also be issued directly to a patient with `planId: null`. |
| Patient invoice and claim | `Invoice.items` contains billed procedures. `Invoice.payments` holds receipts with payer, amount and date. A claim points to the invoice through `invoiceId`. | One invoice can have several claims. The approved amount for each claim limits payments from that insurer. Policies independently connect a patient and a provider through `patientId` and `providerId`. |
| Laboratory order | `patientId`, `planId` and `laboratoryId` connect the order to its clinical and supplier records. The order holds status history, attachment references, cost and payments. | The order detail, patient record and lab profile can show different views of the same job. Recording a fitting also adds a session with `labOrderId` to the plan. |
| Material purchase | A purchase names a `supplierId` and each line has a `materialId`. A goods receipt references `purchaseId`. The resulting inventory movement references `receiptId`. | An invoice creates a payable, a delivery adds stock and a supplier payment settles part or all of the payable. |
| Doctor and clinic accounts | In commission mode an invoice's `doctorCommission` identifies the doctor and terms. Earnings and payouts carry `doctorId`. Expense payments carry `expenseId`. | Doctor balances come from earnings and adjustments less payouts. A clinic bill can have several payments. |

Money is stored in integer fils. For example, an input of 12.500 JOD becomes `12500`. Convert once at the form boundary with `toFils()`. Display through the language service so English and Arabic screens use the same underlying value. See [finance.ts](../frontend/src/app/core/finance.ts) and [language.ts](../frontend/src/app/core/i18n/language.ts).

## Follow a timed visit

An appointment keeps its planned `date`, `start` and `minutes`. Patient entry records `actualStart` and `startedBy`. Exit records `actualEnd` and `endedBy`. The [timing helpers](../frontend/src/app/core/visit-timing.ts) compare the actual interval with the booking. If a visit has a `planId`, completing the visit also records a session for that plan.

The [appointment status code](enum-contracts.md) stays pending or confirmed until exit. An open timer displays **With dentist**. Undoing an accidental start before checkout restores the booking. A clinician can mark completed procedures and leave a note about unfinished work. A checkout by reception leaves clinical details for review. The expected session count is an estimate, so a fifth visit is possible after four expected sessions on an open plan.

## Follow an insured invoice

A patient pays **30 JOD** toward a **100 JOD** invoice. Later, reception learns that insurance should cover **40 JOD**. Here is what the administrator or accountant will see at each step.

| Action | Patient still owes | Insurer share outstanding | Cash received so far |
| --- | ---: | ---: | ---: |
| Issue invoice with the patient responsible for all charges | 100 JOD | 0 JOD | 0 JOD |
| Record the patient's receipt | 70 JOD | 0 JOD | 30 JOD |
| Open the invoice and choose **Add insurance**. Choose a policy valid on the invoice date and set the share to 40 JOD. | 30 JOD | 40 JOD | 30 JOD |
| In Insurance, approve a claim for the full 40 JOD. | 30 JOD | 40 JOD | 30 JOD |
| Record the insurer's 40 JOD payment on the invoice. | 30 JOD | 0 JOD | 70 JOD |

The **Add insurance** action checks existing claims and receipts before changing who owes the balance. Approval sets the collection limit. Recording the payment changes cash received, and the dashboard counts it on the payment date. Follow [invoice detail](../frontend/src/app/features/billing/invoice-detail.ts), [coverage corrections](../frontend/src/app/core/record-corrections.ts), [payment limits](../frontend/src/app/core/finance.ts) and [receipt totals by date](../frontend/src/app/features/overview/revenue-series.ts).

For two policies covering 20% and 30% of a 100 JOD invoice, enter both percentages on the same invoice. Each uses the invoice total as its base. The insurer shares are 20 JOD and 30 JOD, leaving 50 JOD for the patient before payments.

## Follow a laboratory order into Finance

1. A clinical profile links an order to a patient's treatment plan and chooses the lab. Its history records progress through manufacturing, delivery and fitting. A revision can send the order back into production. See [lab transitions](../frontend/src/app/core/laboratory.ts).
2. With a finance profile, recording a cost of **60 JOD** on an order with no prior cost or payments adds 60 JOD to the lab balance. Paying **20 JOD** on that order leaves **40 JOD** owed and adds 20 JOD to cash outflows. Both entries belong to the order. See [LaboratoryStore](../frontend/src/app/core/laboratory-store.ts) and the [finance summary](../frontend/src/app/core/accounts.ts).
3. To reconcile a month, open **Finance → Financial reports**, choose **Laboratory expense report** and select **Month**. Cost changes count on the dates they were recorded, payments count on their payment dates, and the closing balance includes earlier activity through the end of the period. See [laboratory reports](../frontend/src/app/core/clinic-reports.ts).

## Follow a procedure into doctor compensation

Under **Staff → Pay structure**, a clinic administrator can choose **Fixed salary**. This hides rate fields, doctor account pages and commission reports. Issue invoices directly and enter salary payments under **Expenses → Salaries**. The switch preserves historical entries in the totals. Return to **Invoice commission** to review or settle outstanding amounts.

The following rules apply in commission mode.

The staff profile can suggest a rate. Billing records the treating doctor and actual terms on each invoice. For a completed **150 JOD** procedure, **30%** earns **45 JOD**. A fixed commission amount can also be entered in JOD, and the app calculates the equivalent percentage and allocates the amount across eligible billed work.

Completing work before invoicing defers the earning until invoice terms are available. Changing posted earnings records an adjustment. A doctor payout is a separate entry that reduces the balance owed. Follow [invoice commission](../frontend/src/app/core/invoice-commission.ts), [procedure completion and adjustments](../frontend/src/app/core/doctor-accounting.ts) and [doctor accounts](../frontend/src/app/features/finance/doctors.ts).

## Correcting a mistake

| Record | How the correction works |
| --- | --- |
| Patient | An intake profile can edit patient details. A patient with linked records must keep their ID. An eligible removed patient can be restored from the patients screen. |
| Invoice | Finance can change the insurer share within the existing payment and claim limits. Payments, claims or posted doctor earnings block deletion. Posted earnings also lock the general invoice edit. Use the commission action to review a change to earnings. |
| Laboratory order | Clinical profiles can remove an unpaid draft. Removing one with a cost also requires finance access. For work already sent out, the order workflow controls cancellation and keeps its history. |

Eligible removals move the record into `ClinicData.removed`. Restore checks the current patient and plan relationships before returning it to the active list. The shared dialogs call [RecordCorrections](../frontend/src/app/core/record-corrections.ts). The [regression tests](../frontend/src/app/core/record-corrections.spec.ts) show which edits, removals and restores are accepted.

For a supplier invoice, goods receipt and payment worked through with amounts, see the [purchase walkthrough](../frontend/README.md#follow-a-purchase-from-form-to-dashboard). For the connected build, see the [backend integration guide](backend-integration.md). For the storage keys, IndexedDB attachments and demo persistence, see [browser storage](../frontend/README.md#browser-storage-and-api-integration).
