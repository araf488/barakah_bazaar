import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { NOW, promotion } from './fixtures';

vi.mock('../../../../lib/admin/promotions/actions', () => ({
  createPromotionAction: vi.fn(),
  updatePromotionAction: vi.fn(),
}));

const { NewPromotionView, PromotionEditView } = await import('../PromotionEditView');

describe('PromotionEditView', () => {
  it('names the code, its state, its terms and its window, above the form', () => {
    render(
      <PromotionEditView
        now={NOW}
        promotion={promotion({ maxDiscountPoysha: 20000, endsAt: '2026-12-31T17:00:00.000Z' })}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'EID25' })).toBeInTheDocument();
    expect(screen.getByText('Running')).toBeInTheDocument();
    expect(screen.getByText('25% off, up to ৳200.00')).toBeInTheDocument();
    expect(screen.getByText('1 Dec 2026, 9:00 am to 31 Dec 2026, 11:00 pm')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
  });

  it('links back to every promo code', () => {
    render(<PromotionEditView now={NOW} promotion={promotion()} />);

    expect(screen.getByRole('link', { name: 'All promo codes' })).toHaveAttribute(
      'href',
      '/admin/promotions',
    );
  });
});

describe('NewPromotionView', () => {
  it('has a heading, a back link and a blank create form', () => {
    render(<NewPromotionView />);

    expect(screen.getByRole('heading', { level: 1, name: 'New promo code' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All promo codes' })).toHaveAttribute(
      'href',
      '/admin/promotions',
    );
    expect(screen.getByRole('button', { name: 'Create promo code' })).toBeInTheDocument();
    expect(screen.getByLabelText('Code')).toHaveValue('');
  });
});
