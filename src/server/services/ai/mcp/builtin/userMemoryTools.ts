import type { NativeToolDefinition } from '../../../../../core/ai/tools/ToolRegistry';
import type { ToolExecutionContext } from '../../../../../core/ai/agent/types';
import { USER_MEMORY_TEXT_MAX } from '../../../../../shared/api/contracts/ai/userMemory';
import { getUserMemoryService, type UserMemoryService } from '../../userMemory.service';

/**
 * #31 decision 22 — the user's own assistant memory, for every signed-in user. Both tools act on
 * the run's user only (`context.actorUserId`); there is no argument that names another user.
 * They never touch the shared workspace memory (`read_memory` / `write_memory`, developers).
 */

export const REMEMBER_FOR_ME_TOOL_NAME = 'remember_for_me';
export const FORGET_FOR_ME_TOOL_NAME = 'forget_for_me';
export const USER_MEMORY_TOOL_NAMES: readonly string[] = [REMEMBER_FOR_ME_TOOL_NAME, FORGET_FOR_ME_TOOL_NAME];

const NO_USER = {
  ok: false as const,
  summary: 'No signed-in user in this run, so there is no personal memory to change.',
  error: 'no_user',
};

const runUserId = (context?: ToolExecutionContext): number | null => {
  const id = Number(context?.actorUserId);
  return Number.isInteger(id) && id > 0 ? id : null;
};

export const executeRememberForMe = async (
  args: Record<string, unknown>,
  context?: ToolExecutionContext,
  service: UserMemoryService = getUserMemoryService(),
) => {
  const userId = runUserId(context);
  if (!userId) return NO_USER;
  const text = typeof args.text === 'string' ? args.text : '';
  const result = await service.remember(userId, text, 'assistant');
  if (!result.ok) {
    return { ok: false as const, summary: result.message, error: result.code };
  }
  return {
    ok: true as const,
    summary: result.created
      ? `Remembered for this user (#${result.item.id}). They can see and delete it in My assistant memory.`
      : `Already remembered (#${result.item.id}); moved it to the top.`,
    data: { item: result.item },
  };
};

export const executeForgetForMe = async (
  args: Record<string, unknown>,
  context?: ToolExecutionContext,
  service: UserMemoryService = getUserMemoryService(),
) => {
  const userId = runUserId(context);
  if (!userId) return NO_USER;
  const id = typeof args.id === 'number' ? args.id : typeof args.id === 'string' && /^\d+$/.test(args.id.trim()) ? Number(args.id) : undefined;
  const text = typeof args.text === 'string' ? args.text : undefined;
  const result = await service.forget(userId, { ...(id !== undefined ? { id } : {}), ...(text ? { text } : {}) });
  if (!result.ok) {
    return {
      ok: false as const,
      summary: result.message,
      error: result.code,
      ...(result.candidates ? { data: { candidates: result.candidates } } : {}),
    };
  }
  return {
    ok: true as const,
    summary: `Forgot #${result.removed.id}: "${result.removed.text}".`,
    data: { removed: result.removed },
  };
};

export const createUserMemoryTools = (): NativeToolDefinition[] => [
  {
    name: REMEMBER_FOR_ME_TOOL_NAME,
    description: `Keep one short fact or preference about the current user in their personal assistant memory, so later chats of this user only can use it (for example "answer in Persian", "my team is Finance", "show amounts in millions"). Use it only when the user asks you to remember something, or clearly states a lasting preference about how you should work for them. One fact per call, in the user's own words, at most ${USER_MEMORY_TEXT_MAX} characters. Never store secrets (passwords, keys, tokens, codes) or personal numbers (national id, passport, phone, card or account numbers, email addresses): the tool refuses them; tell the user it was not saved and why. This is the user's own memory, not the shared workspace memory (write_memory is for developers' project notes). The user sees and deletes these in My assistant memory.`,
    group: 'openapi',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The fact or preference to remember, as one short sentence.' },
      },
      required: ['text'],
    },
    execute: async (args, context) => executeRememberForMe(args, context),
  },
  {
    name: FORGET_FOR_ME_TOOL_NAME,
    description: 'Delete one item from the current user\'s personal assistant memory, when the user asks you to forget it or says it is no longer true. Give its id (the #id shown in the user memory block) or its words; when several memories match the words nothing is deleted and they come back as candidates, so ask which one. Acts on this user\'s memory only.',
    group: 'openapi',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'number', description: 'Id of the memory (the number after # in the user memory block).' },
        text: { type: 'string', description: 'Words of the memory, when the id is not known.' },
      },
    },
    execute: async (args, context) => executeForgetForMe(args, context),
  },
];
