import { Role } from './models';
const financeLinks = [
  ['Finance overview', '/finance', 'home'],
  ['Expenses', '/finance/expenses', 'receipt'],
  ['Doctor compensation', '/finance/compensation', 'staff'],
  ['Doctor payments', '/finance/doctor-payments', 'wallet'],
  ['Supplier balances', '/finance/supplier-balances', 'box'],
  ['Financial reports', '/finance/reports', 'chart'],
];
export function financeNavigation(commissions: boolean) {
  return commissions
    ? financeLinks
    : financeLinks.filter(
        ([, path]) => path !== '/finance/compensation' && path !== '/finance/doctor-payments',
      );
}
export const activePage = {
  paths: 'exact',
  queryParams: 'ignored',
  fragment: 'ignored',
  matrixParams: 'ignored',
} as const;
const admin: Role = 'Clinic administrator';
export const navigation: { path: string; title: string; icon: string; roles: Role[] }[] = [
  { path: 'overview', title: 'Dashboard', icon: 'home', roles: [admin] },
  {
    path: 'appointments',
    title: 'Appointments',
    icon: 'calendar',
    roles: [admin, 'Dentist', 'Receptionist'],
  },
  { path: 'patients', title: 'Patients', icon: 'users', roles: [admin, 'Dentist', 'Receptionist'] },
  {
    path: 'plans',
    title: 'Treatment plans',
    icon: 'plan',
    roles: [admin, 'Dentist', 'Receptionist'],
  },
  { path: 'reports/reviews', title: 'Patient reviews', icon: 'star', roles: [admin] },
  {
    path: 'laboratories',
    title: 'Dental laboratories',
    icon: 'laboratory',
    roles: [admin, 'Dentist', 'Receptionist', 'Accountant'],
  },
  { path: 'billing', title: 'Billing', icon: 'card', roles: [admin, 'Accountant'] },
  { path: 'insurance', title: 'Insurance', icon: 'shield', roles: [admin, 'Accountant'] },
  { path: 'inventory', title: 'Inventory', icon: 'box', roles: [admin] },
  { path: 'finance', title: 'Finance', icon: 'coins', roles: [admin, 'Accountant'] },
  { path: 'reports', title: 'Reports', icon: 'chart', roles: [admin, 'Accountant'] },
  { path: 'staff', title: 'Staff', icon: 'staff', roles: [admin] },
];
export const homeFor = (role: Role) => navigation.find((item) => item.roles.includes(role))!.path;
