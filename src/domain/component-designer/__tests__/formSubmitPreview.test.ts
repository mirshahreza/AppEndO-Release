import { describe, expect, it } from 'vitest';
import { createInitialDesignerState, designerReducer } from '../state';
import { summarizeFormBindingPreview } from '../bindingResourceModel';

const previewFor = (primaryKey: string | undefined, scenario: 'create' | 'createEdit') => {
  const state = designerReducer(createInitialDesignerState(), {
    type: 'set-data-source',
    dataSourceId: 'customers',
    dataSource: {
      id: 'customers',
      name: 'Customers',
      endpoint: '/api/customers',
      primaryKey,
      fields: ['id', 'email'],
      operations: {
        create: { method: 'POST', endpoint: '/api/customers/new' },
        update: { method: 'PUT', endpoint: '/api/customers/:id' },
      },
    },
  });
  return summarizeFormBindingPreview(state.document, state.bindingDefinitions, {
    scenario,
    regionNodeId: state.document.rootNodeId,
    dataSourceId: 'customers',
    fieldMappings: [],
    submitEventTarget: 'onSubmit',
    successBehaviors: [],
  });
};

describe('form submit preview', () => {
  it('shows both addresses when the method depends on the record', () => {
    expect(previewFor('id', 'createEdit')).toMatchObject({
      submitEndpoint: '/api/customers/:id',
      submitCreateEndpoint: '/api/customers/new',
    });
  });

  it('shows the create address when every save is a POST', () => {
    const create = previewFor('id', 'create');
    expect(create).toMatchObject({ submitMethod: 'POST', submitEndpoint: '/api/customers/new' });
    expect(create.submitCreateEndpoint).toBeUndefined();
  });
});
