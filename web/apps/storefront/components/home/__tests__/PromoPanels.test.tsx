import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '../../../test/intl';
import { PromoPanels } from '../PromoPanels';

describe('PromoPanels', () => {
  it.each([
    ['en' as const, 'See doi', '/en/search?q=Doi'],
    ['en' as const, 'See dates', '/en/search?q=Dates'],
    ['bn' as const, 'দই দেখুন', `/bn/search?q=${encodeURIComponent('দই')}`],
    ['bn' as const, 'খেজুর দেখুন', `/bn/search?q=${encodeURIComponent('খেজুর')}`],
  ])('leads to what the shop has of its line (%s, “%s”)', (locale, name, href) => {
    renderWithIntl(<PromoPanels />, locale);
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
  });

  it('treats its photographs as texture, with empty alt text and reserved space', () => {
    const { container } = renderWithIntl(<PromoPanels />);

    for (const img of container.querySelectorAll('img')) {
      expect(img).toHaveAttribute('alt', '');
      expect(img).toHaveAttribute('width', '800');
      expect(img).toHaveAttribute('loading', 'lazy');
    }
  });

  it('makes no sourcing claim the business has not confirmed', () => {
    renderWithIntl(<PromoPanels />);
    expect(screen.queryByText(/Saudi|imported|same-day/i)).not.toBeInTheDocument();
  });
});
