import type { ArtifactAuthority } from '../../api/contracts/endo/semanticPlanAuthority.types';

export const PLAN_AUTHORITY_CULTURE_KEY: Record<ArtifactAuthority, string> = {
  SCAFFOLD: 'endo.planAuthority.scaffold',
  INFERRED: 'endo.planAuthority.inferred',
  EVIDENCE_BACKED: 'endo.planAuthority.evidenceBacked',
  VALIDATED: 'endo.planAuthority.validated',
  APPROVED: 'endo.planAuthority.approved',
};

export const PLAN_AUTHORITY_TITLE_CULTURE_KEY: Partial<Record<ArtifactAuthority, string>> = {
  SCAFFOLD: 'endo.planAuthority.scaffoldTitle',
};

/** Badge chrome for engineering plan authority (#331 P2). */
export const planAuthorityBadgeClassName = (authority: ArtifactAuthority): string => {
  switch (authority) {
    case 'SCAFFOLD':
    case 'INFERRED':
      return 'bg-amber-50 text-amber-800 ring-amber-100';
    case 'EVIDENCE_BACKED':
      return 'bg-slate-50 text-slate-700 ring-slate-200';
    case 'VALIDATED':
    case 'APPROVED':
      return 'bg-emerald-50 text-emerald-700 ring-emerald-100';
    default:
      return 'bg-white text-slate-600 ring-slate-200';
  }
};