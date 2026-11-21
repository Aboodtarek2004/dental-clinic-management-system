import { Role } from './models';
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
  { path: 'plans', title: 'Treatment plans', icon: 'plan', roles: [admin, 'Dentist'] },
  { path: 'billing', title: 'Billing', icon: 'card', roles: [admin, 'Accountant'] },
  { path: 'insurance', title: 'Insurance', icon: 'shield', roles: [admin, 'Accountant'] },
  { path: 'inventory', title: 'Inventory', icon: 'box', roles: [admin] },
  { path: 'reports', title: 'Reports', icon: 'chart', roles: [admin, 'Accountant'] },
  { path: 'staff', title: 'Staff', icon: 'staff', roles: [admin] },
];
export const homeFor = (role: Role) => navigation.find((item) => item.roles.includes(role))!.path;
