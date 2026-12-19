export type { RoleRecord } from '../../shared/api/contracts/roles/types';

export type RoleFormState = {
  name: string;
  note: string;
};

type RoleTypeFilter = 'ALL' | 'BUILT_IN' | 'CUSTOM';

type RoleSortField = 'created_at' | 'id' | 'name' | 'note';

export type ToastState = {
  type: 'success' | 'error';
  text: string;
};
