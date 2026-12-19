/**
 * #31 decision 22 — the shared workspace memory (`read_memory` / `write_memory`: project notes and
 * conventions in `.appendo/workspace-memory.json` and the `_project_notes` setting) is read by
 * every run that has it, so it is for developers: ADMIN and DEVELOPER only. What one regular user
 * tells the assistant goes to their own memory (`remember_for_me`), never here.
 */
export const WORKSPACE_MEMORY_TOOL_NAMES: readonly string[] = ['read_memory', 'write_memory'];

const WORKSPACE_MEMORY_TOOL_NAME_SET = new Set(WORKSPACE_MEMORY_TOOL_NAMES);

export const isWorkspaceMemoryToolName = (name: string): boolean => WORKSPACE_MEMORY_TOOL_NAME_SET.has(name);

export const WORKSPACE_MEMORY_TOOL_REFUSAL = 'The shared workspace memory is for admins and developers only. To remember something for this user, use remember_for_me.';
