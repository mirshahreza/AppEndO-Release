import React from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { AppButton } from '../../../shared/ui';

type RelationsConvertHeaderActionProps = {
  label: string;
  onClick: () => void;
};

/** Header action that opens the convert dialog of a relation. */
export const RelationsConvertHeaderAction: React.FC<RelationsConvertHeaderActionProps> = ({
  label,
  onClick,
}) => (
  <AppButton type="button" intent="secondary" size="sm" className="shrink-0" onClick={onClick}>
    <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />
    {label}
  </AppButton>
);
