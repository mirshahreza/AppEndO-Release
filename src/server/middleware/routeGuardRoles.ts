import type { RequestHandler } from 'express';

/**
 * #203 — what a route guard asks for, readable without running it: `[]` is any signed-in user, else
 * one of the roles. The assistant uses it to know whom an operation of a package is for; the guard
 * itself stays the gate.
 */
const rolesByGuard = new WeakMap<object, readonly string[]>();

export const withGuardRoles = <T extends RequestHandler>(guard: T, roles: readonly string[]): T => {
  rolesByGuard.set(guard, roles.map((role) => role.toUpperCase()));
  return guard;
};

export const guardRolesOf = (handler: unknown): readonly string[] | undefined => (
  typeof handler === 'function' ? rolesByGuard.get(handler) : undefined
);
