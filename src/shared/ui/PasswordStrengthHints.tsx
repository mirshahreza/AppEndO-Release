import React, { useMemo } from 'react';
import { Check, Circle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { authPublicKey } from '../../core/culture/translations/cultureKeyHelpers';
import {
  evaluatePasswordStrength,
  passwordStrengthBarClass,
  passwordStrengthTextClass,
  type PasswordStrengthLabel,
} from '../lib/passwordStrength';
import { PASSWORD_MIN_LENGTH, PRIVILEGED_PASSWORD_MIN_LENGTH } from '../api/contracts/auth/passwordPolicy';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from './neutralTones';

const strengthKey = (suffix: string) => authPublicKey(`passwordStrength.${suffix}`);

const LEVEL_KEYS: Record<PasswordStrengthLabel, string> = {
  Weak: strengthKey('level.weak'),
  Fair: strengthKey('level.fair'),
  Good: strengthKey('level.good'),
  Strong: strengthKey('level.strong'),
};

export type PasswordStrengthHintsProps = {
  password: string;
  /** Shortest password the server takes from this user: `passwordMinLengthFor(roles)`. */
  minLength?: number;
};

export const PasswordStrengthHints: React.FC<PasswordStrengthHintsProps> = ({ password, minLength = PASSWORD_MIN_LENGTH }) => {
  const t = useOptionalCultureT();
  const strength = useMemo(() => evaluatePasswordStrength(password, minLength), [password, minLength]);
  const ruleKey = strengthKey(minLength >= PRIVILEGED_PASSWORD_MIN_LENGTH ? 'rule.lengthPrivileged' : 'rule.length');

  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 ps-[4px] text-xs leading-none">
      <span className={cn('shrink-0 font-semibold uppercase tracking-wider', TEXT_MUTED_CLASS)}>{t(strengthKey('title'))}</span>
      <div className="h-1 w-14 shrink-0 overflow-hidden rounded-full bg-slate-200">
        <div
          className={cn('h-full rounded-full transition-all duration-200', passwordStrengthBarClass(strength.label))}
          style={{ width: `${strength.fillPercent}%` }}
        />
      </div>
      <span className={cn('shrink-0 font-semibold', passwordStrengthTextClass(strength.label))}>
        {t(LEVEL_KEYS[strength.label])}
      </span>
      <span className={cn('inline-flex items-center gap-0.5', strength.longEnough ? cn('font-medium', TEXT_SECONDARY_CLASS) : TEXT_MUTED_CLASS)}>
        {strength.longEnough ? (
          <Check className="h-3 w-3 shrink-0 text-emerald-600" aria-hidden />
        ) : (
          <Circle className="h-3 w-3 shrink-0 text-slate-300" aria-hidden />
        )}
        {t(ruleKey)}
      </span>
    </div>
  );
};
