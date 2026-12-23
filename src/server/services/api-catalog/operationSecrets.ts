import type { OperationDefinition } from './operationRegistry';

export const SECRET_NAME_PATTERN = /pass(word)?|secret|token|api[-_]?key|credential/i;

export const isSecretOperationField = (name: string, operation: Pick<OperationDefinition, 'secretFields'>): boolean => (
  SECRET_NAME_PATTERN.test(name) || (operation.secretFields ?? []).includes(name)
);
