import type { User } from '../api/types';

export const POLICY_LABEL = {
  NoMeal: 'No meal',
  DefaultMeal: 'Default meal',
  AdministratorAssignment: 'Admin assigns',
} as const;

export const PAYMENT_MODEL_LABEL = {
  CompanyFunded: 'Company-funded',
  EmployeeFunded: 'Employee-funded',
  SharedAllowance: 'Shared allowance',
} as const;

export const ROLE_LABEL: Record<User['role'], string> = {
  cateringAdmin: 'Catering admin', operator: 'Catering operator', kitchen: 'Kitchen and dispatch', finance: 'Finance', corporateAdmin: 'Corporate admin',
};
