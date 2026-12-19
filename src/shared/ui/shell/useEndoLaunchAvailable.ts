import { useAuth } from '../../../contexts/AuthContext';
import { useAvailableAiModelsQuery } from '../../api/queries/aiModels';

/**
 * Whether an "Ask AppEndO" launch (CACL) can work for this viewer: the AppEndO chat API is
 * admin-only (`/api/ai`), and at least one model must have an API key. Surfaces hide their
 * launch button otherwise.
 */
export function useEndoLaunchAvailable(): boolean {
  const { currentUser } = useAuth();
  const isAdmin = Boolean(currentUser?.roles?.some((role) => role.toUpperCase() === 'ADMIN'));
  const modelsQuery = useAvailableAiModelsQuery(isAdmin);
  return isAdmin && (modelsQuery.data?.models.length ?? 0) > 0;
}
