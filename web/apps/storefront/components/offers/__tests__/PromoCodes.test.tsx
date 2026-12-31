import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { announcedPromotion } from '../../../test/fixtures';
import { renderWithIntl } from '../../../test/intl';
import { PromoCodes } from '../PromoCodes';

const FULL = announcedPromotion({
  minSubtotalPoysha: 50000,
  maxDiscountPoysha: 20000,
  perCustomerLimit: 1,
  endsAt: '2026-12-31T17:59:00.000Z',
});

describe('PromoCodes', () => {
  it('is left out while no code is running', () => {
    const { container } = renderWithIntl(<PromoCodes promotions={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('gives the code, what it saves and every condition checkout will ask for', () => {
    renderWithIntl(<PromoCodes promotions={[FULL]} />);
    const section = within(screen.getByRole('region', { name: 'Promo codes' }));

    expect(section.getByText('EID25')).toBeInTheDocument();
    expect(section.getByText('Eid sale')).toBeInTheDocument();
    expect(section.getByText('25% off, up to ৳200.00')).toBeInTheDocument();
    expect(section.getByText('When your products come to ৳500.00 or more')).toBeInTheDocument();
    expect(section.getByText('Once per customer')).toBeInTheDocument();
    // 17:59 UTC is one minute to midnight in Dhaka.
    expect(section.getByText(/^Until 31 December.*11:59/)).toBeInTheDocument();
    expect(section.getByRole('button', { name: 'Copy code EID25' })).toBeInTheDocument();
  });

  it('says it in Bangla to a Bangla reader', () => {
    renderWithIntl(<PromoCodes promotions={[FULL]} />, 'bn');

    expect(screen.getByRole('heading', { name: 'প্রোমো কোড' })).toBeInTheDocument();
    expect(screen.getByText('ঈদ অফার')).toBeInTheDocument();
    expect(screen.getByText('২৫% ছাড়, সর্বোচ্চ ৳২০০.০০')).toBeInTheDocument();
    expect(screen.getByText('পণ্যের দাম ৳৫০০.০০ বা তার বেশি হলে')).toBeInTheDocument();
    expect(screen.getByText('প্রত্যেকে ১ বার')).toBeInTheDocument();
    expect(screen.getByText(/^৩১ ডিসেম্বর.*১১:৫৯.* পর্যন্ত$/)).toBeInTheDocument();
  });

  it.each([
    [{}, '25% off'],
    [{ type: 'FIXED_AMOUNT' as const, value: 10000 }, '৳100.00 off'],
    [{ type: 'FREE_DELIVERY' as const, value: 0 }, 'Free delivery'],
  ])('names what %j is worth, with no conditions it does not have', (over, worth) => {
    renderWithIntl(<PromoCodes promotions={[announcedPromotion(over)]} />);

    expect(screen.getByText(worth)).toBeInTheDocument();
    expect(screen.getAllByRole('list')).toHaveLength(1);
  });

  it('falls back to the English name when there is no Bangla one', () => {
    renderWithIntl(<PromoCodes promotions={[announcedPromotion({ nameBn: null })]} />, 'bn');
    expect(screen.getByText('Eid sale')).toBeInTheDocument();
  });

  it('sits one heading level lower inside another section', () => {
    renderWithIntl(<PromoCodes promotions={[FULL]} heading="h3" />);
    expect(screen.getByRole('heading', { level: 3, name: 'Promo codes' })).toBeInTheDocument();
  });
});
