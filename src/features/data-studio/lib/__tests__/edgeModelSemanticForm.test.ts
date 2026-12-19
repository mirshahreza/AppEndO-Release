import { describe, expect, it } from 'vitest';
import type { EdgeModelDefinition } from '../../../../shared/api/contracts/data-api';
import type { DbEnrichmentDocumentationObject } from '../../../../shared/api/contracts/db-enrichment';
import {
  fillSemanticFormFromEnrichment,
  formToSemantic,
  isSemanticColumnFormFilled,
  semanticToForm,
  splitTerms,
} from '../edgeModelSemanticForm';

/** #31 Phase 4 (decision 16) — the modeler's "Meaning for the assistant" form. */

const columnNames = ['id', 'customer_id', 'status'];

describe('edge model semantic form', () => {
  it('round-trips a layer through the form', () => {
    const semantic = {
      description: 'One customer order.',
      synonyms: { fa: ['سفارش', 'خرید'], en: ['purchase'] },
      columns: { status: { description: 'State.', enumSamples: ['A = active, open', 'C = cancelled'], personal: true } },
      relationships: [{ column: 'customer_id', references: { model: 'em_c', column: 'id' }, description: 'Buyer.' }],
    };
    const form = semanticToForm(semantic, columnNames);
    expect(form.synonyms.fa).toBe('سفارش, خرید');
    expect(form.columns.status!.enumSamples).toBe('A = active, open; C = cancelled');
    expect(Object.keys(form.columns)).toEqual(columnNames);
    expect(formToSemantic(form)).toEqual(semantic);
  });

  it('splits synonyms on Latin and Arabic commas and leaves out half-filled relationships', () => {
    expect(splitTerms('سفارش، خرید , order,,')).toEqual(['سفارش', 'خرید', 'order']);
    const form = semanticToForm(undefined, columnNames);
    form.synonyms.fa = 'سفارش، خرید';
    form.relationships.push({ column: 'customer_id', model: '', targetColumn: '', description: 'x' });
    expect(formToSemantic(form)).toEqual({ synonyms: { fa: ['سفارش', 'خرید'] } });
  });

  it('gives null for an empty form, so saving clears the layer', () => {
    expect(formToSemantic(semanticToForm(undefined, columnNames))).toBeNull();
    expect(isSemanticColumnFormFilled(semanticToForm(undefined, columnNames).columns.id)).toBe(false);
  });

  it('fills only empty fields from DB enrichment, with value glossaries and relations to modeled tables', () => {
    const form = semanticToForm({ columns: { status: { description: 'Written by a person.' } } }, columnNames);
    const documented: DbEnrichmentDocumentationObject = {
      objectType: 'TABLE',
      objectName: 'orders',
      purpose: 'Customer orders.',
      confidence: 0.8,
      sourceOfTruth: 'INFERRED',
      columns: [
        { name: 'status', dataType: 'char', isPrimaryKey: false, meaning: 'AI meaning.', confidence: 0.7, confidenceBasis: 'value_sampled', valueGlossary: [{ value: 'A', meaning: 'active' }, { value: 'X', meaning: '' }] },
        { name: 'customer_id', dataType: 'int', isPrimaryKey: false, meaning: 'Who ordered.', confidence: 0.9, confidenceBasis: 'fk_lookup_sampled' },
        { name: 'not_modeled', dataType: 'int', isPrimaryKey: false, meaning: 'x', confidence: 0.4, confidenceBasis: 'name_pattern_only' },
      ],
      relations: [
        { fromColumn: 'customer_id', toTable: 'Customers', toColumn: 'id', intent: 'The buyer.', confidence: 0.9 },
        { fromColumn: 'customer_id', toTable: 'unmodeled', toColumn: 'id', intent: 'x', confidence: 0.9 },
      ],
    };
    const peers = [{ id: 'em_c', objectName: 'customers', columns: [{ name: 'id' }] }] as unknown as EdgeModelDefinition[];
    const { form: next, filled } = fillSemanticFormFromEnrichment(form, documented, peers);
    expect(filled).toBe(4);
    expect(next.description).toBe('Customer orders.');
    expect(next.columns.status).toMatchObject({ description: 'Written by a person.', enumSamples: 'A = active; X' });
    expect(next.columns.customer_id!.description).toBe('Who ordered.');
    expect(next.relationships).toEqual([{ column: 'customer_id', model: 'em_c', targetColumn: 'id', description: 'The buyer.' }]);
    // A second fill adds nothing.
    expect(fillSemanticFormFromEnrichment(next, documented, peers).filled).toBe(0);
  });
});
