import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '../../../test/intl';
import { RefundNotice } from '../RefundNotice';

describe('RefundNotice', () => {
  it('says how much is coming back, why and where to, and promises no date', () => {
    renderWithIntl(<RefundNotice refund={{ poysha: 256000, cancelled: true }} />);

    const notice = screen.getByRole('region', { name: 'Your refund is on its way' });
    expect(notice).toHaveTextContent('৳2,560.00');
    expect(notice).toHaveTextContent('This order is cancelled, so we are sending your money back');
    expect(notice).toHaveTextContent('the card or account you paid from');
    expect(notice).toHaveTextContent('It can take several days.');
  });

  it('calls no order cancelled that is not', () => {
    renderWithIntl(<RefundNotice refund={{ poysha: 10000, cancelled: false }} />);

    const notice = screen.getByRole('region', { name: 'Your refund is on its way' });
    expect(notice).toHaveTextContent('৳100.00');
    expect(notice).toHaveTextContent('We are sending this money back to the card or account');
    expect(notice).not.toHaveTextContent('cancelled');
  });

  it('names no amount it does not know', () => {
    renderWithIntl(<RefundNotice refund={{ poysha: null, cancelled: true }} />);
    expect(screen.getByRole('region')).not.toHaveTextContent('৳');
  });

  it('shows nothing when no money is coming back', () => {
    const { container } = renderWithIntl(<RefundNotice refund={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says it in Bangla on a Bangla page', () => {
    renderWithIntl(<RefundNotice refund={{ poysha: 256000, cancelled: false }} />, 'bn');
    expect(screen.getByRole('heading', { name: 'আপনার টাকা ফেরত যাচ্ছে' })).toBeInTheDocument();
    expect(screen.getByRole('region')).toHaveTextContent('৳২,৫৬০.০০');
    expect(screen.getByRole('region')).toHaveTextContent('টাকা ফেরত না যাওয়া পর্যন্ত');
  });
});
