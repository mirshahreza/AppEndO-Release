import type { BuiltinCapabilityPackRegistrar } from './types';
import { createOpenApiTools } from './openapiTools';

/** appendo-openapi — find_operations · offer_form · run_operation · find_skills · use_skill · find_verified_queries · remember_for_me · forget_for_me (#321, approval for writes) · get_openapi_spec (G15). */
export const registerOpenApiPackTools: BuiltinCapabilityPackRegistrar = (registry) => {
  createOpenApiTools().forEach((tool) => registry.register(tool));
};
