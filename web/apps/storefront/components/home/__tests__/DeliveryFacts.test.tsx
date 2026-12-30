import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '../../../test/intl';
import { DeliveryFacts } from '../DeliveryFacts';

describe('DeliveryFacts', () => {
  it('states the three delivery and payment facts the API enforces', () => {
    renderWithIntl(<DeliveryFacts takesOnline />);

    expect(screen.getByRole('heading', { name: 'How your order reaches you' })).toBeInTheDocument();
    expect(
      screen
        .getAllByRole('listitem')
        .map((li) => li.firstElementChild?.nextSibling?.firstChild?.textContent),
    ).toEqual([
      'Cold chain for perishables',
      'Pick your delivery slot',
      'Cash on delivery or online',
    ]);
  });

  it('promises cash alone while the shop takes no online payment', () => {
    renderWithIntl(<DeliveryFacts takesOnline={false} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('Cash on delivery')).toBeInTheDocument();
    expect(screen.queryByText(/online/i)).not.toBeInTheDocument();
  });

  it('makes no certification, same-day or returns promise', () => {
    renderWithIntl(<DeliveryFacts takesOnline />);
    expect(screen.queryByText(/certified|same-day|10 AM|refund|return/i)).not.toBeInTheDocument();
  });
});
