// @vitest-environment jsdom
/**
 * #483 — the password strength hints show culture text, never hardcoded English.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import usBundle from '../../../core/system-extensions/culture-packs/us/bundle';
import irBundle from '../../../core/system-extensions/culture-packs/ir/bundle';
import iqBundle from '../../../core/system-extensions/culture-packs/iq/bundle';

vi.mock('../../../core/culture/CultureContext', () => ({
  useOptionalCultureT: () => (key: string) => irBundle[key] ?? `MISSING:${key}`,
}));

import {
  PASSWORD_MIN_LENGTH,
  PRIVILEGED_PASSWORD_MIN_LENGTH,
  passwordMinLengthFor,
} from '../../../shared/api/contracts/auth/passwordPolicy';
import { evaluatePasswordStrength } from '../../../shared/lib/passwordStrength';
import { PasswordStrengthHints } from '../../../shared/ui/PasswordStrengthHints';

const STRENGTH_KEYS = [
  'title',
  'level.weak',
  'level.fair',
  'level.good',
  'level.strong',
  'rule.length',
  'rule.lengthPrivileged',
].map((suffix) => `auth.public.passwordStrength.${suffix}`);

describe('password strength hints culture text (#483)', () => {
  afterEach(() => cleanup());

  it('ships every key in en, fa and ar, with fa and ar translated', () => {
    for (const key of STRENGTH_KEYS) {
      expect(usBundle[key], key).toBeTruthy();
      expect(irBundle[key], key).toBeTruthy();
      expect(iqBundle[key], key).toBeTruthy();
      expect(irBundle[key], key).not.toBe(usBundle[key]);
      expect(iqBundle[key], key).not.toBe(usBundle[key]);
    }
  });

  it('renders the title, level and rule from culture keys', () => {
    const { container } = render(<PasswordStrengthHints password="violet harbour lantern" />);
    expect(screen.getByText(irBundle['auth.public.passwordStrength.title'])).toBeTruthy();
    expect(screen.getByText(irBundle['auth.public.passwordStrength.level.strong'])).toBeTruthy();
    expect(screen.getByText(irBundle['auth.public.passwordStrength.rule.length'])).toBeTruthy();
    expect(container.textContent).not.toMatch(/Strength|Weak|Fair|Good|Strong|MISSING/);
  });

  it('shows the rule for administrators', () => {
    render(<PasswordStrengthHints password="elevenchars" minLength={PRIVILEGED_PASSWORD_MIN_LENGTH} />);
    expect(screen.getByText(irBundle['auth.public.passwordStrength.rule.lengthPrivileged'])).toBeTruthy();
    expect(screen.getByText(irBundle['auth.public.passwordStrength.level.weak'])).toBeTruthy();
  });

  it('asks for no more than the server: length, no kinds of characters (#327)', () => {
    expect(evaluatePasswordStrength('violet harbour lantern', PASSWORD_MIN_LENGTH)).toMatchObject({ longEnough: true, label: 'Strong' });
    expect(evaluatePasswordStrength('Aa1!', PASSWORD_MIN_LENGTH)).toMatchObject({ longEnough: false, label: 'Weak' });
    expect(evaluatePasswordStrength('aaaaaaaaaaaaaaaaaaaa', PASSWORD_MIN_LENGTH).label).toBe('Weak');
    expect(passwordMinLengthFor(['staff'])).toBe(PASSWORD_MIN_LENGTH);
    expect(passwordMinLengthFor(['STAFF', 'developer'])).toBe(PRIVILEGED_PASSWORD_MIN_LENGTH);
  });
});
