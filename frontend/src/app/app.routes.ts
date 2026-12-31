import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { ClinicStore } from './core/clinic-store';
import { homeFor, navigation } from './core/navigation';

const permitted: CanActivateFn = (route) => {
  const store = inject(ClinicStore);
  const feature = navigation.find((item) => item.path === route.url[0]?.path);
  return (
    feature?.roles.includes(store.role()) ||
    inject(Router).createUrlTree(['/', homeFor(store.role())])
  );
};
const clinicalLabWork: CanActivateFn = () =>
  inject(ClinicStore).clinical() || inject(Router).createUrlTree(['/laboratories']);
const commissionAccounts: CanActivateFn = () =>
  inject(ClinicStore).commissions() || inject(Router).createUrlTree(['/finance']);
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'overview' },
  {
    path: 'overview',
    canActivate: [permitted],
    title: 'Clinic overview',
    loadComponent: () => import('./features/overview/overview').then((m) => m.Overview),
  },
  {
    path: 'appointments',
    canActivate: [permitted],
    title: 'Appointments',
    loadComponent: () => import('./features/appointments/appointments').then((m) => m.Appointments),
  },
  {
    path: 'patients',
    canActivate: [permitted],
    title: 'Patients',
    loadComponent: () => import('./features/patients/patients').then((m) => m.Patients),
  },
  {
    path: 'patients/:id',
    canActivate: [permitted],
    title: 'Patient record',
    loadComponent: () => import('./features/patients/patient-record').then((m) => m.PatientRecord),
  },
  {
    path: 'plans',
    canActivate: [permitted],
    title: 'Treatment plans',
    loadComponent: () => import('./features/plans/plans').then((m) => m.Plans),
  },
  {
    path: 'laboratories',
    canActivate: [permitted],
    title: 'Dental laboratories',
    loadComponent: () => import('./features/laboratories/laboratories').then((m) => m.Laboratories),
  },
  {
    path: 'laboratories/orders/new',
    canActivate: [permitted, clinicalLabWork],
    title: 'New laboratory order',
    loadComponent: () =>
      import('./features/laboratories/order-editor').then((m) => m.LabOrderEditor),
  },
  {
    path: 'laboratories/orders/:id/edit',
    canActivate: [permitted, clinicalLabWork],
    title: 'Edit laboratory order',
    loadComponent: () =>
      import('./features/laboratories/order-editor').then((m) => m.LabOrderEditor),
  },
  {
    path: 'laboratories/orders/:id',
    canActivate: [permitted],
    title: 'Laboratory order',
    loadComponent: () =>
      import('./features/laboratories/order-detail').then((m) => m.LabOrderDetail),
  },
  {
    path: 'laboratories/directory/:id',
    canActivate: [permitted],
    title: 'Laboratory profile',
    loadComponent: () =>
      import('./features/laboratories/laboratory-profile').then((m) => m.LaboratoryProfile),
  },
  {
    path: 'billing',
    canActivate: [permitted],
    title: 'Billing',
    loadComponent: () => import('./features/billing/billing').then((m) => m.Billing),
  },
  {
    path: 'billing/:id',
    canActivate: [permitted],
    title: 'Invoice',
    loadComponent: () => import('./features/billing/invoice-detail').then((m) => m.InvoiceDetail),
  },
  {
    path: 'insurance',
    canActivate: [permitted],
    title: 'Insurance',
    loadComponent: () => import('./features/operations/insurance').then((m) => m.Insurance),
  },
  {
    path: 'inventory',
    canActivate: [permitted],
    title: 'Inventory',
    loadComponent: () => import('./features/operations/inventory').then((m) => m.Inventory),
  },
  {
    path: 'reports/reviews',
    title: 'Patient reviews',
    canActivate: [
      permitted,
      () =>
        inject(ClinicStore).role() === 'Clinic administrator' ||
        inject(Router).createUrlTree(['/reports']),
    ],
    loadComponent: () =>
      import('./features/reviews/review-dashboard').then((m) => m.ReviewDashboard),
  },
  {
    path: 'reports',
    canActivate: [permitted],
    title: 'Reports',
    loadComponent: () => import('./features/operations/reports').then((m) => m.Reports),
  },
  {
    path: 'staff',
    canActivate: [permitted],
    title: 'Staff',
    loadComponent: () => import('./features/operations/staff').then((m) => m.StaffPage),
  },
  {
    path: 'inventory/movements',
    canActivate: [permitted],
    title: 'Stock movements',
    data: { movements: true },
    loadComponent: () => import('./features/operations/inventory').then((m) => m.Inventory),
  },
  {
    path: 'inventory/purchases',
    canActivate: [permitted],
    title: 'Purchases',
    loadComponent: () => import('./features/finance/purchases').then((m) => m.Purchases),
  },
  {
    path: 'inventory/suppliers',
    canActivate: [permitted],
    title: 'Suppliers',
    loadComponent: () => import('./features/finance/suppliers').then((m) => m.Suppliers),
  },
  {
    path: 'inventory/payments',
    canActivate: [permitted],
    title: 'Supplier payments',
    data: { payments: true },
    loadComponent: () => import('./features/finance/suppliers').then((m) => m.Suppliers),
  },
  {
    path: 'finance',
    canActivate: [permitted],
    title: 'Finance overview',
    loadComponent: () =>
      import('./features/finance/finance-overview').then((m) => m.FinanceOverview),
  },
  {
    path: 'finance/expenses',
    canActivate: [permitted],
    title: 'Expenses',
    loadComponent: () => import('./features/finance/expenses').then((m) => m.Expenses),
  },
  {
    path: 'finance/compensation',
    canActivate: [permitted, commissionAccounts],
    title: 'Doctor compensation',
    loadComponent: () => import('./features/finance/doctors').then((m) => m.DoctorAccounts),
  },
  {
    path: 'finance/doctor-payments',
    canActivate: [permitted, commissionAccounts],
    title: 'Doctor payments',
    data: { payments: true },
    loadComponent: () => import('./features/finance/doctors').then((m) => m.DoctorAccounts),
  },
  {
    path: 'finance/supplier-balances',
    canActivate: [permitted],
    title: 'Supplier balances',
    data: { area: 'Finance' },
    loadComponent: () => import('./features/finance/suppliers').then((m) => m.Suppliers),
  },
  {
    path: 'finance/reports',
    canActivate: [permitted],
    title: 'Financial reports',
    data: { area: 'Finance' },
    loadComponent: () => import('./features/operations/reports').then((m) => m.Reports),
  },
  { path: '**', redirectTo: 'overview' },
];
