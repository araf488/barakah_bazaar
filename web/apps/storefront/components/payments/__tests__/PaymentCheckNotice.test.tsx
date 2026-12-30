import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '../../../test/intl';
import { PaymentCheckNotice } from '../PaymentCheckNotice';

describe('PaymentCheckNotice', () => {
  it('says why the order is not packed yet, and accuses nobody', () => {
    renderWithIntl(<PaymentCheckNotice held />);

    const notice = screen.getByRole('region', { name: 'We are checking your payment' });
    expect(notice).toHaveTextContent('We have received it.');
    expect(notice).toHaveTextContent('before your order goes any further');
    expect(notice).toHaveTextContent('You do not need to do anything.');
    expect(notice).not.toHaveTextContent(/risk|fraud|suspicious/i);
  });

  it('shows nothing for any other order', () => {
    const { container } = renderWithIntl(<PaymentCheckNotice held={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says it in Bangla on a Bangla page', () => {
    renderWithIntl(<PaymentCheckNotice held />, 'bn');
    expect(screen.getByRole('region', { name: 'আপনার পেমেন্ট যাচাই করা হচ্ছে' })).toHaveTextContent(
      'আপনাকে কিছু করতে হবে না।',
    );
  });
});
