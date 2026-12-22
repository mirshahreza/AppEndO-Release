import { useCallback } from 'react';
import { refusedError } from '../api/mutationErrorMessage';

import { apiFetch } from '../api/client';
import type { UiContextChatCommand } from './UiContextChatPanel';

export type UiContextAssistApiResponse = {
  success?: boolean;
  text?: string;
  commands?: string[];
  error?: string;
};

export async function postUiContextAssist(
  apiPath: string,
  body: Record<string, unknown>,
  failureMessage = 'AI assist request failed.',
): Promise<UiContextAssistApiResponse> {
  const response = await apiFetch(apiPath, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as UiContextAssistApiResponse;
  if (!response.ok || !data.success) {
    throw refusedError(data, failureMessage);
  }
  return data;
}

export function mapUiContextAssistCommandStrings(
  commands: unknown,
  build: (command: string, index: number) => UiContextChatCommand,
): UiContextChatCommand[] {
  const rawCommands = Array.isArray(commands)
    ? commands.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
  return rawCommands.map(build);
}

export function useUiContextAssistSend(
  apiPath: string,
  failureMessage?: string,
): (body: Record<string, unknown>) => Promise<UiContextAssistApiResponse> {
  return useCallback(
    (body: Record<string, unknown>) => postUiContextAssist(apiPath, body, failureMessage),
    [apiPath, failureMessage],
  );
}