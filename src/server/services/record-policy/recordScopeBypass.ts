import { rolesHaveFunctionAccessBypass } from '../../../shared/lib/server-functions/functionAccessBypass';
import type { SessionScopeSnapshot } from './sessionScope.service';

/** ADMIN / DEVELOPER (and built-in admin account via isAdmin) skip row scope. */
export const sessionBypassesRecordScope = (session: SessionScopeSnapshot | null | undefined): boolean => {
  if (!session) {
    return false;
  }
  if (session.isAdmin) {
    return true;
  }
  return rolesHaveFunctionAccessBypass(session.roles);
};