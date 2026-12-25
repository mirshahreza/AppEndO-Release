import { isPasswordLongEnough } from '../api/contracts/auth/passwordPolicy';

export type PasswordStrengthLabel = 'Weak' | 'Fair' | 'Good' | 'Strong';

type PasswordStrength = {
  label: PasswordStrengthLabel;
  /** 0 to 100, for the bar. */
  fillPercent: number;
  longEnough: boolean;
};

/**
 * Length only, like the server (#327): no "one capital and one digit" rule. Below the shortest allowed length
 * it is always weak. Text of the labels comes from culture keys (`auth.public.passwordStrength.*`).
 */
export const evaluatePasswordStrength = (password: string, minLength: number): PasswordStrength => {
  const longEnough = isPasswordLongEnough(password, minLength);
  const extra = [...password].length - minLength;
  // The same few characters again and again are quick to guess at any length.
  const repeats = new Set(password).size < 5;
  const label = !longEnough || repeats ? 'Weak' : extra < 4 ? 'Fair' : extra < 8 ? 'Good' : 'Strong';
  const fillPercent = password ? { Weak: 25, Fair: 50, Good: 75, Strong: 100 }[label] : 0;
  return { label, fillPercent, longEnough };
};

export const passwordStrengthBarClass = (label: PasswordStrengthLabel): string => {
  switch (label) {
    case 'Weak':
      return 'bg-rose-500';
    case 'Fair':
      return 'bg-amber-500';
    case 'Good':
      return 'bg-emerald-500';
    case 'Strong':
      return 'bg-emerald-600';
    default:
      return 'bg-slate-300';
  }
};

export const passwordStrengthTextClass = (label: PasswordStrengthLabel): string => {
  switch (label) {
    case 'Weak':
      return 'text-rose-700';
    case 'Fair':
      return 'text-amber-700';
    case 'Good':
      return 'text-emerald-700';
    case 'Strong':
      return 'text-emerald-800';
    default:
      return 'text-slate-600';
  }
};
