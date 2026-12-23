import type { DelegatedGrantOperation, GrantPreApproval } from '../../../shared/api/contracts/ai/delegatedGrant';
import type { OperationRisk } from '../../../shared/api/contracts/api-catalog/types';
import { validateJsonSchema } from '../../utils/jsonSchemaValidate';
import { isSecretOperationField } from '../api-catalog/operationSecrets';
import type { OperationDefinition } from '../api-catalog/operationRegistry';

/**
 * #243 — writes the user allowed ahead of time. The user fixes where the write goes and what it
 * does (recipient, record, amount); the assistant only writes the text of the fields left free. So
 * text the run has read cannot turn the write to someone or something else.
 */

/** Why this write cannot be allowed ahead of time as described; null when it can. */
export const preApprovalProblem = (operation: OperationDefinition, risk: OperationRisk, value: GrantPreApproval): string | null => {
  if (risk !== 'write') return 'only a write can be allowed ahead of time';
  const fixed = Object.keys(value.fixed);
  const free = Object.keys(value.free);
  for (const name of [...fixed, ...free]) {
    const property = operation.input.properties[name];
    if (!property) return `it has no input "${name}"`;
    if (isSecretOperationField(name, operation)) return `"${name}" is secret`;
  }
  const both = fixed.find((name) => free.includes(name));
  if (both) return `"${both}" is both fixed and free`;
  const notText = free.find((name) => operation.input.properties[name]!.type !== 'string' || operation.input.properties[name]!.enum);
  if (notText) return `"${notText}" is not free text; fix its value`;
  const missing = (operation.input.required ?? []).find((name) => !fixed.includes(name) && !free.includes(name));
  if (missing) return `"${missing}" is required; fix its value or leave it free`;
  const valid = validateJsonSchema({ ...operation.input, required: [] }, value.fixed);
  return valid.valid ? null : valid.errors.join('; ');
};

/**
 * The call's arguments under the pre-approval, with the fixed values put in. Null when the call
 * goes beyond it (another value, another field, a longer text): then the user is asked.
 */
export const applyPreApproval = (allowed: DelegatedGrantOperation, args: Record<string, unknown>): Record<string, unknown> | null => {
  if (allowed.mode !== 'pre_approved' || !allowed.preApproval) return null;
  const { fixed, free } = allowed.preApproval;
  for (const [name, value] of Object.entries(args)) {
    if (Object.hasOwn(fixed, name)) {
      if (value !== fixed[name]) return null;
    } else if (!Object.hasOwn(free, name) || typeof value !== 'string' || value.length > free[name]!) {
      return null;
    }
  }
  return { ...args, ...fixed };
};
