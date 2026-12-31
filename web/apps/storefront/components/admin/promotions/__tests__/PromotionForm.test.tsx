import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { promotion } from './fixtures';

vi.mock('../../../../lib/admin/promotions/actions', () => ({
  createPromotionAction: vi.fn(),
  updatePromotionAction: vi.fn(),
}));

const actions = await import('../../../../lib/admin/promotions/actions');
const { PromotionForm } = await import('../PromotionForm');

const sent = (action: unknown) =>
  Object.fromEntries(vi.mocked(action as (p: unknown, f: FormData) => unknown).mock.calls[0]![1]);
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const options = (label: string) =>
  within(screen.getByLabelText(label))
    .getAllByRole('option')
    .map((option) => option.textContent);

beforeEach(() => vi.clearAllMocks());

describe('PromotionForm, new code', () => {
  it('starts as a percentage, switched on, with the three types to choose from', () => {
    render(<PromotionForm />);

    expect(screen.getByLabelText('Type')).toHaveValue('PERCENTAGE');
    expect(options('Type')).toEqual(['Percentage off', 'Fixed amount off', 'Free delivery']);
    expect(screen.getByLabelText('Percent off')).toHaveValue('');
    expect(screen.getByLabelText('Most a customer can save (৳, optional)')).toHaveValue('');
    expect(screen.getByLabelText('Switched on')).toBeChecked();
    expect(screen.getByLabelText('Starts')).toHaveAttribute('type', 'datetime-local');
    expect(screen.getByLabelText('Ends (optional)')).toHaveAttribute('type', 'datetime-local');
  });

  it('swaps to an amount and hides the cap for a fixed amount', () => {
    render(<PromotionForm />);

    type('Type', 'FIXED_AMOUNT');

    expect(screen.getByLabelText('Amount off (৳)')).toBeInTheDocument();
    expect(screen.queryByLabelText('Percent off')).toBeNull();
    expect(screen.queryByLabelText('Most a customer can save (৳, optional)')).toBeNull();
  });

  it('shows a note and no amount, percent or cap for free delivery', () => {
    render(<PromotionForm />);

    type('Type', 'FREE_DELIVERY');

    expect(
      screen.getByText(
        'Free delivery takes the delivery fee off the order. There is no amount to set.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Amount off (৳)')).toBeNull();
    expect(screen.queryByLabelText('Percent off')).toBeNull();
    expect(screen.queryByLabelText('Most a customer can save (৳, optional)')).toBeNull();
  });

  it('brings the percent and cap back when switched to a percentage again', () => {
    render(<PromotionForm />);
    type('Type', 'FREE_DELIVERY');

    type('Type', 'PERCENTAGE');

    expect(screen.getByLabelText('Percent off')).toBeInTheDocument();
    expect(screen.getByLabelText('Most a customer can save (৳, optional)')).toBeInTheDocument();
    expect(screen.queryByText(/Free delivery takes the delivery fee off the order/)).toBeNull();
  });

  it('offers Create, with no promotion id', () => {
    const { container } = render(<PromotionForm />);

    expect(screen.getByRole('button', { name: 'Create promo code' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    expect(container.querySelector('input[name=promotionId]')).toBeNull();
  });

  it('creates from what was typed', async () => {
    vi.mocked(actions.createPromotionAction).mockResolvedValue({
      status: 'error',
      message: 'That code is already used.',
      at: 1,
    });
    render(<PromotionForm />);
    type('Code', 'eid25');
    type('Name (English)', 'Eid sale');
    type('Percent off', '25');
    type('Starts', '2026-12-20T09:00');
    fireEvent.click(screen.getByRole('button', { name: 'Create promo code' }));

    await waitFor(() => expect(actions.createPromotionAction).toHaveBeenCalled());
    expect(sent(actions.createPromotionAction)).toMatchObject({
      type: 'PERCENTAGE',
      code: 'eid25',
      nameEn: 'Eid sale',
      percent: '25',
      startsAt: '2026-12-20T09:00',
      isActive: 'on',
    });
    expect(sent(actions.createPromotionAction)).not.toHaveProperty('promotionId');
    expect(actions.updatePromotionAction).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toHaveTextContent('That code is already used.');
    expect(screen.getByLabelText('Code')).toHaveValue('eid25');
  });
});

describe('PromotionForm, existing code', () => {
  const saved = promotion({
    nameBn: 'ঈদ',
    maxDiscountPoysha: 20000,
    minSubtotalPoysha: 100000,
    startsAt: '2026-12-20T03:00:00.000Z',
    endsAt: '2026-12-19T20:30:00.000Z',
    usageLimit: 500,
    perCustomerLimit: 1,
  });

  it('starts from the saved values, in Dhaka time and taka', () => {
    render(<PromotionForm promotion={saved} />);

    expect(screen.getByLabelText('Code')).toHaveValue('EID25');
    expect(screen.getByLabelText('Name (English)')).toHaveValue('Eid sale');
    expect(screen.getByLabelText('Name (Bangla, optional)')).toHaveValue('ঈদ');
    expect(screen.getByLabelText('Type')).toHaveValue('PERCENTAGE');
    expect(screen.getByLabelText('Percent off')).toHaveValue('25');
    expect(screen.getByLabelText('Most a customer can save (৳, optional)')).toHaveValue('200.00');
    expect(screen.getByLabelText('Minimum basket (৳, optional)')).toHaveValue('1000.00');
    expect(screen.getByLabelText('Starts')).toHaveValue('2026-12-20T09:00');
    expect(screen.getByLabelText('Ends (optional)')).toHaveValue('2026-12-20T02:30');
    expect(screen.getByLabelText('Total uses (optional)')).toHaveValue('500');
    expect(screen.getByLabelText('Uses per customer (optional)')).toHaveValue('1');
    expect(screen.getByLabelText('Switched on')).toBeChecked();
  });

  it('leaves optional fields empty when the code has none', () => {
    render(<PromotionForm promotion={promotion()} />);

    expect(screen.getByLabelText('Name (Bangla, optional)')).toHaveValue('');
    expect(screen.getByLabelText('Most a customer can save (৳, optional)')).toHaveValue('');
    expect(screen.getByLabelText('Minimum basket (৳, optional)')).toHaveValue('');
    expect(screen.getByLabelText('Ends (optional)')).toHaveValue('');
    expect(screen.getByLabelText('Total uses (optional)')).toHaveValue('');
  });

  it('keeps a new code off the shop until staff tick the box', () => {
    render(<PromotionForm />);

    expect(screen.getByLabelText('Show to everyone')).not.toBeChecked();
  });

  it('shows a code that is on the shop as ticked', () => {
    render(<PromotionForm promotion={promotion({ isPublic: true })} />);

    expect(screen.getByLabelText('Show to everyone')).toBeChecked();
  });

  it('shows a switched-off code unchecked', () => {
    render(<PromotionForm promotion={promotion({ isActive: false })} />);

    expect(screen.getByLabelText('Switched on')).not.toBeChecked();
  });

  it('prefills a fixed amount in taka', () => {
    render(<PromotionForm promotion={promotion({ type: 'FIXED_AMOUNT', value: 9950 })} />);

    expect(screen.getByLabelText('Type')).toHaveValue('FIXED_AMOUNT');
    expect(screen.getByLabelText('Amount off (৳)')).toHaveValue('99.50');
  });

  // The amount and percent fields sit in the same place in different branches; without their own
  // keys React reused one <input> and a taka amount turned up in the percent box.
  it('does not carry the saved amount over to a different type', () => {
    render(<PromotionForm promotion={promotion({ type: 'FIXED_AMOUNT', value: 9950 })} />);

    type('Type', 'PERCENTAGE');

    expect(screen.getByLabelText('Percent off')).toHaveValue('');
  });

  it('offers Save, with the hidden promotion id', () => {
    const { container } = render(<PromotionForm promotion={saved} />);

    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create promo code' })).toBeNull();
    expect(container.querySelector('input[name=promotionId]')).toHaveValue('pr1');
  });

  it('saves with the promotion id and says so', async () => {
    vi.mocked(actions.updatePromotionAction).mockResolvedValue({ status: 'done', at: 1 });
    render(<PromotionForm promotion={saved} />);
    type('Total uses (optional)', '600');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(actions.updatePromotionAction).toHaveBeenCalled());
    expect(sent(actions.updatePromotionAction)).toMatchObject({
      promotionId: 'pr1',
      code: 'EID25',
      type: 'PERCENTAGE',
      percent: '25',
      usageLimit: '600',
      startsAt: '2026-12-20T09:00',
      isActive: 'on',
    });
    expect(actions.createPromotionAction).not.toHaveBeenCalled();
    expect(await screen.findByRole('status')).toHaveTextContent('Promo code saved.');
  });
});
