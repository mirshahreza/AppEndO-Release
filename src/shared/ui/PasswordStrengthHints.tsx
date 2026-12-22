import React, { useMemo } from 'react';
import { Check, Circle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { authPublicKey } from '../../core/culture/translations/cultureKeyHelpers';
import {
  evaluatePasswordStrength,
  passwordStrengthBarClass,
  passwordStrengthTextClass,
  type PasswordCriterionId,
  type PasswordStrengthLabel,
} from '../lib/passwordStrength';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from './neutralTones';

const strengthKey = (suffix: string) => authPublicKey(`passwordStrength.${suffix}`);

const LEVEL_KEYS: Record<PasswordStrengthLabel, string> = {
  Weak: strengthKey('level.weak'),
  Fair: strengthKey('level.fair'),
  Good: strengthKey('level.good'),
  Strong: strengthKey('level.strong'),
};

const RULE_KEYS: Record<PasswordCriterionId, string> = {
  length: strengthKey('rule.length'),
  lower: strengthKey('rule.lower'),
  upper: strengthKey('rule.upper'),
  digit: strengthKey('rule.digit'),
  symbol: strengthKey('rule.symbol'),
};

export type PasswordStrengthHintsProps = {
  password: string;
};

export const PasswordStrengthHints: React.FC<PasswordStrengthHintsProps> = ({ password }) => {
  const t = useOptionalCultureT();
  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);
  const fillPercent = Math.round((strength.score / strength.maxScore) * 100);

  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 ps-[4px] text-xs leading-none">
      <span className={cn('shrink-0 font-semibold uppercase tracking-wider', TEXT_MUTED_CLASS)}>{t(strengthKey('title'))}</span>
      <div className="h-1 w-14 shrink-0 overflow-hidden rounded-full bg-slate-200">
        <div
          className={cn('h-full rounded-full transition-all duration-200', passwordStrengthBarClass(strength.label))}
          style={{ width: `${fillPercent}%` }}
        />
      </div>
      <span className={cn('shrink-0 font-semibold', passwordStrengthTextClass(strength.label))}>
        {t(LEVEL_KEYS[strength.label])}
      </span>
      <div className="flex flex-wrap items-center gap-2.5">
        {strength.criteria.map((criterion) => (
          <span
            key={criterion.id}
            title={t(RULE_KEYS[criterion.id])}
            className="inline-flex items-center gap-0.5"
          >
            {criterion.met ? (
              <Check className="h-3 w-3 shrink-0 text-emerald-600" aria-hidden />
            ) : (
              <Circle className="h-3 w-3 shrink-0 text-slate-300" aria-hidden />
            )}
            <bdi dir="ltr" className={criterion.met ? cn('font-medium', TEXT_SECONDARY_CLASS) : TEXT_MUTED_CLASS}>
              {criterion.shortLabel}
            </bdi>
          </span>
        ))}
      </div>
    </div>
  );
};
