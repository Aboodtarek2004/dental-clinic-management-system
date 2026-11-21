# Dental Clinic OS

[دليل التشغيل بالعربية](README.ar.md) · [Frontend architecture](frontend/README.md) · [Contributing](CONTRIBUTING.md)

Dental Clinic OS is an Angular 22 frontend for a single dental practice. A team member can follow a visit from booking to a tooth finding, treatment plan, invoice and payment. The dashboard brings the day’s appointments, receipts, pending insurance claims and low-stock alerts into one view.

The application runs locally with fictional records. Each browser keeps its own working copy of the data, so teammates can test workflows independently. Use fictional patient information and attachments when demonstrating the app.

![Arabic clinic dashboard in the Ice blue appearance](design-previews/blue/dashboard-ice-ar.jpg)

The sidebar also offers the [Classic blue appearance](design-previews/blue/dashboard-classic-ar.jpg).

## Run the app

Use Git, Node.js **26.13.0** and npm **11.6.2** to reproduce the handoff environment. The Angular CLI is installed with the project. Sign in to GitHub with an account that has access to this private repository.

```sh
git clone https://github.com/Aboodtarek2004/dental-clinic-management-system.git
cd dental-clinic-management-system/frontend
npm ci
npm start
```

Open the [local dashboard](http://127.0.0.1:4201/overview). The first session opens as **Salma Ali**, the demo clinic administrator. Select the staff name or avatar in the top bar to try another role. Stop the development server with `Ctrl+C`.

## Try one complete visit

1. On the dashboard, select **Add patient** and enter a fictional patient. In their record, select **Book visit**. The calendar checks both the patient’s and the dentist’s availability.
2. Open **Dental chart** in the sidebar and choose the patient. Select a tooth by its FDI number, record a finding, then use **Plan procedure** to carry that patient and tooth into a new treatment plan.
3. Open the saved plan and choose **Create invoice**. Record a partial patient payment and check the remaining balance. For an insured invoice, record the claim approval and the insurer’s eventual payment separately.
4. Return to the dashboard and open **Daily revenue** to see the invoices with payments received on the selected date. In **Reports**, choose a day, week or month and export the results to Excel.

## Demo workspaces

| Role | Available work |
| --- | --- |
| Clinic administrator | Dashboard, appointments, patients, dental charts, plans, billing, insurance, inventory, reports and staff |
| Dentist | Own appointments and plans, linked patient records, clinical notes, dental charts and attachments |
| Receptionist | Scheduling, waiting list, patient registration and administrative patient details |
| Accountant | Invoices, payments, insurance and financial reports |

Use the language switch in the sidebar or mobile header to change between English and العربية. Arabic uses a right-to-left layout. The tooth chart preserves the patient’s anatomical left and right. Under **Appearance** in the sidebar, each staff profile can choose Classic blue or Ice blue on this browser.

## Verify a change

Run both commands from `frontend/`.

```sh
npm test -- --watch=false
npm run build
```

The production browser files are written to `frontend/dist/dental-clinic/browser/`. For a static preview, serve that directory and route application URLs such as `/patients/P-1042` to `index.html`.

The [frontend guide](frontend/README.md) maps the routes, storage and business rules. The [contribution guide](CONTRIBUTING.md) covers branches, testing and pull requests.
