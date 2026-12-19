import { z } from 'zod';

/**
 * #31 decision 22 — per-user assistant memory: short facts and preferences one user asked the
 * assistant to remember. Only that user's runs read them, and only that user sees and deletes
 * them (My assistant memory in the chat panel). The shared workspace memory (`read_memory` /
 * `write_memory`) is a different store, for developers.
 */

export const USER_MEMORY_SOURCES = ['assistant', 'user'] as const;
export type UserMemorySource = (typeof USER_MEMORY_SOURCES)[number];

/** Most characters in one memory. */
export const USER_MEMORY_TEXT_MAX = 500;
/** Most memories one user keeps. */
export const USER_MEMORY_MAX_ITEMS = 200;

export type UserMemory = {
  id: number;
  text: string;
  source: UserMemorySource;
  createdAt: string;
  updatedAt: string;
};

/**
 * Why a memory was not saved or not found. `secret`: it looks like a password, key or token;
 * `personal`: it looks like a personal number (national id, phone, card, account, email);
 * `limit`: the user already keeps the most memories; `not_found`: no such memory of this user;
 * `ambiguous`: the words given to forget match more than one memory; `invalid`: empty or too long.
 */
export const USER_MEMORY_ERROR_CODES = ['secret', 'personal', 'limit', 'not_found', 'ambiguous', 'invalid'] as const;
export type UserMemoryErrorCode = (typeof USER_MEMORY_ERROR_CODES)[number];

/** Body of `POST /api/ai/my-memory`. */
export const addUserMemoryInputSchema = z.object({
  text: z.string().trim().min(1).max(USER_MEMORY_TEXT_MAX),
}).strict();
export type AddUserMemoryInput = z.infer<typeof addUserMemoryInputSchema>;
