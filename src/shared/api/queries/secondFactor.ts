import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost } from '../client';
import type { SecondFactorEnrolment, SecondFactorStatus } from '../contracts/auth/secondFactor';
import { profileQueryKeys } from './profile';

type Answer<T> = Partial<T> & { success?: boolean; error?: string; errorKey?: string };

/** The server's refusal, for `serverErrorText`. */
export class SecondFactorError extends Error {
  constructor(readonly data: { error?: string; errorKey?: string }) {
    super(data.error ?? 'Request failed.');
    this.name = 'SecondFactorError';
  }
}

const send = async <T>(path: string, body: object): Promise<T> => {
  const { data, response } = await apiPost<Answer<T>>(path, body);
  if (!response.ok || !data.success) throw new SecondFactorError(data);
  return data as T;
};

export function useSecondFactorStatusQuery(enabled = true) {
  return useQuery({
    queryKey: profileQueryKeys.secondFactor(),
    queryFn: async () => {
      const { data, response } = await apiGet<Answer<SecondFactorStatus>>('/api/auth/second-factor');
      if (!response.ok || !data.success) throw new SecondFactorError(data);
      return data as SecondFactorStatus;
    },
    enabled,
    staleTime: 0,
  });
}

const useSecondFactorMutation = <TInput extends object, TResult = unknown>(path: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TInput) => send<TResult>(path, input),
    // Keys and recovery codes must not stay in the cache after the dialog.
    gcTime: 0,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: profileQueryKeys.secondFactor() });
    },
  });
};

export const useStartSecondFactorMutation = () =>
  useSecondFactorMutation<{ password: string }, SecondFactorEnrolment>('/api/auth/second-factor/enrol');
export const useConfirmSecondFactorMutation = () =>
  useSecondFactorMutation<{ otpCode: string }, { recoveryCodes: string[] }>('/api/auth/second-factor/confirm');
export const useRenewRecoveryCodesMutation = () =>
  useSecondFactorMutation<{ otpCode: string }, { recoveryCodes: string[] }>('/api/auth/second-factor/recovery-codes');
export const useTurnSecondFactorOffMutation = () =>
  useSecondFactorMutation<{ password: string; otpCode: string }>('/api/auth/second-factor/turn-off');
export const useReauthMutation = () =>
  useSecondFactorMutation<{ password?: string; otpCode?: string }>('/api/auth/reauth');
