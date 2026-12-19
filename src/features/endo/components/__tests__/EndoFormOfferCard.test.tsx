// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { EndoFormOffer } from '../../../../shared/api/contracts/ai/agentTypes';

vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
}));

const { EndoFormOfferCard } = await import('../EndoFormOfferCard');

/** #31 (decision 18) — the chat card for an operation that has a form. */
const offer: EndoFormOffer = {
  operationId: 'data.customers.create',
  titleKey: 'apiCatalog.ops.data.customers.create.title',
  source: { kind: 'form', portal: 'shop', pageKey: 'customers', path: '/shop/customers', formLabel: 'Add customer' },
  endpoint: { method: 'POST', path: '/api/customers' },
  values: { name: 'Sara' },
};

afterEach(cleanup);

describe('EndoFormOfferCard', () => {
  it('shows the form label and opens the form', () => {
    const onOpenForm = vi.fn();
    const onContinueInChat = vi.fn();
    render(<EndoFormOfferCard offer={offer} onOpenForm={onOpenForm} onContinueInChat={onContinueInChat} />);
    expect(screen.getByText('endo.formOffer.title')).toBeTruthy();
    expect(screen.getByTestId('endo-form-offer-name').textContent).toBe('Add customer');
    fireEvent.click(screen.getByRole('button', { name: 'endo.formOffer.open' }));
    expect(onOpenForm).toHaveBeenCalledWith(offer);
    expect(onContinueInChat).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('endo.formOffer.opened');
    expect(screen.queryByRole('button', { name: 'endo.formOffer.continue' })).toBeNull();
  });

  it('continues in chat with a chat message', () => {
    const onOpenForm = vi.fn();
    const onContinueInChat = vi.fn();
    render(<EndoFormOfferCard offer={offer} onOpenForm={onOpenForm} onContinueInChat={onContinueInChat} />);
    fireEvent.click(screen.getByRole('button', { name: 'endo.formOffer.continue' }));
    expect(onContinueInChat).toHaveBeenCalledWith('endo.formOffer.continueMessage');
    expect(onOpenForm).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('endo.formOffer.continued');
  });

  it('names a runtime API by its own title (#31 decision 13)', () => {
    const runtimeOffer: EndoFormOffer = {
      ...offer,
      source: { ...offer.source, formLabel: undefined },
      titleTexts: { us: 'Add customer', ir: 'افزودن مشتری' },
    };
    render(<EndoFormOfferCard offer={runtimeOffer} onOpenForm={vi.fn()} onContinueInChat={vi.fn()} />);
    // No culture provider in this test: the English title.
    expect(screen.getByTestId('endo-form-offer-name').textContent).toBe('Add customer');
  });

  it('waits to continue in chat while the chat is busy', () => {
    render(<EndoFormOfferCard offer={offer} disabled onOpenForm={vi.fn()} onContinueInChat={vi.fn()} />);
    expect((screen.getByRole('button', { name: 'endo.formOffer.continue' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'endo.formOffer.open' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
