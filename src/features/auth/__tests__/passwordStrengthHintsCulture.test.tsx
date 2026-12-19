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

import { PasswordStrengthHints } from '../../../shared/ui/PasswordStrengthHints';

const STRENGTH_KEYS = [
  'title',
  'level.weak',
  'level.fair',
  'level.good',
  'level.strong',
  'rule.length',
  'rule.lower',
  'rule.upper',
  'rule.digit',
  'rule.symbol',
  'notStrongEnough',
].map((suffix) => `auth.public.passwordStrength.${suffix}`);

describe('password strength hints culture text (#483)', () => {
  afterEach(() => cleanup());

  it('ships every key in en, fa and ar, with fa and ar translated', () => {
    for (const key of STRENGTH_KEYS) {
      expect(usBundle[key], key).toBeTruthy();
      expect(irBundle[key], key).toBeTruthy();
      expect(iqBundle[key], key).toBeTruthy();
      if (key !== 'auth.public.passwordStrength.rule.symbol') {
        expect(irBundle[key], key).not.toBe(usBundle[key]);
        expect(iqBundle[key], key).not.toBe(usBundle[key]);
      }
    }
  });

  it('renders the title, level and rule tooltips from culture keys', () => {
    const { container } = render(<PasswordStrengthHints password="Abcdefg1!" />);
    expect(screen.getByText(irBundle['auth.public.passwordStrength.title'])).toBeTruthy();
    expect(screen.getByText(irBundle['auth.public.passwordStrength.level.strong'])).toBeTruthy();
    const titles = Array.from(container.querySelectorAll('[title]')).map((node) => node.getAttribute('title'));
    expect(titles).toEqual([
      irBundle['auth.public.passwordStrength.rule.length'],
      irBundle['auth.public.passwordStrength.rule.lower'],
      irBundle['auth.public.passwordStrength.rule.upper'],
      irBundle['auth.public.passwordStrength.rule.digit'],
      irBundle['auth.public.passwordStrength.rule.symbol'],
    ]);
    expect(container.textContent).not.toMatch(/Strength|Weak|Fair|Good|Strong|MISSING/);
  });

  it('shows the weak level for a short password', () => {
    render(<PasswordStrengthHints password="a" />);
    expect(screen.getByText(irBundle['auth.public.passwordStrength.level.weak'])).toBeTruthy();
  });
});
