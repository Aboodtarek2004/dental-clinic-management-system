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
  { path: '**', redirectTo: 'overview' },
];
