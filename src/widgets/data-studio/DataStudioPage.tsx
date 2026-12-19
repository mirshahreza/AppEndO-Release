import React from 'react';
import { DataStudioPage as DataStudioFeaturePage } from '../../features/data-studio/DataStudioPage';
import { EdgeModelModelerRecordPoliciesDialog } from '../../features/record-policy/EdgeModelModelerRecordPoliciesDialog';

/**
 * Data Studio page with the record-policies editor. The editor belongs to the
 * record-policy feature, so it is wired here rather than inside features/data-studio.
 */
export const DataStudioPage: React.FC = () => (
  <DataStudioFeaturePage
    renderRecordPoliciesDialog={(props) => <EdgeModelModelerRecordPoliciesDialog {...props} />}
  />
);
