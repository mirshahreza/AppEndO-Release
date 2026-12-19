import type { AttributeVisibility } from '../../../shared/api/contracts/attributes/types';

export type MergedContextEntry = {
  value: unknown;
  visibility: AttributeVisibility;
};