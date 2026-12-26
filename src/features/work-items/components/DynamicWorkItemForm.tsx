import React from 'react';
import Form, { type IChangeEvent } from '@rjsf/core';
import type { RJSFSchema, UiSchema } from '@rjsf/utils';
import { workItemFormValidator } from '../lib/workItemFormValidator';
import './DynamicWorkItemForm.css';

type DynamicWorkItemFormProps = {
  /** Already-unwrapped raw JSON Schema (the `.schema` half of the node's `JsonSchemaRefOrInline` `outputSchema`). */
  schema: RJSFSchema;
  /** Optional author-time layout/widget override layer (`WorkItemNodeDefinition.outputUiSchema`, HWF-1.1) — omit for a reasonable default render straight from `schema`. */
  uiSchema?: UiSchema;
  formData: unknown;
  onChange: (data: unknown) => void;
  disabled?: boolean;
};

/**
 * HWF-1.3 — schema-driven runtime form renderer for `formMode: 'DYNAMIC_SCHEMA_FORM'` Work Items.
 * No submit button of its own (`<></>` as children) — the Work Item Inbox's own Complete button
 * drives submission; this component only owns live value + client-side validation feedback. The
 * server's `validateAgainstJsonSchema` gate (HWF-1.2) re-checks the value at completion time; the
 * browser cannot run ajv under the content policy, see `workItemFormValidator`.
 */
export const DynamicWorkItemForm: React.FC<DynamicWorkItemFormProps> = ({ schema, uiSchema, formData, onChange, disabled }) => (
  <div className="dynamic-work-item-form">
    <Form
      schema={schema}
      uiSchema={uiSchema}
      formData={formData}
      validator={workItemFormValidator}
      liveValidate
      disabled={disabled}
      onChange={(e: IChangeEvent) => onChange(e.formData)}
    >
      <></>
    </Form>
  </div>
);
