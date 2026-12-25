import { describe, expect, it } from 'vitest';
import { lookupEmbeddedEnglish } from '../../../core/culture/embeddedTranslationBundles';
import {
  findInstallNodeType,
  INSTALL_NODE_TYPE_CAPABILITIES,
  INSTALL_NODE_TYPES,
} from '../../../shared/install/installWizardSteps';
import { getInstallNodeTypeOptions } from '../installWizardI18n';

const options = getInstallNodeTypeOptions(lookupEmbeddedEnglish);

describe('install node types', () => {
  it('shows what each type has', () => {
    const included = Object.fromEntries(options.map((option) => [
      option.id,
      option.features.filter((feature) => feature.included).map((feature) => feature.id),
    ]));
    expect(included).toEqual({
      full: ['development', 'administration', 'apps', 'worker'],
      production: ['administration', 'apps', 'worker'],
      service: ['apps'],
      worker: ['worker'],
    });
  });

  it('marks the types that work next to another node', () => {
    expect(options.filter((option) => option.joinsInstallation).map((option) => option.id))
      .toEqual(['service', 'worker']);
  });

  it('finds the type of saved capabilities, in any order', () => {
    for (const nodeType of INSTALL_NODE_TYPES) {
      expect(findInstallNodeType([...INSTALL_NODE_TYPE_CAPABILITIES[nodeType]].reverse())).toBe(nodeType);
    }
    expect(findInstallNodeType(['service', 'worker'])).toBeUndefined();
    expect(findInstallNodeType([])).toBeUndefined();
  });
});
