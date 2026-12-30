import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const linkStatus = vi.hoisted(() => ({ pending: false }));
vi.mock('next/link', async (original) => ({
  ...(await original<typeof import('next/link')>()),
  useLinkStatus: () => linkStatus,
}));

const { OverviewTabs } = await import('../OverviewTabs');

beforeEach(() => {
  linkStatus.pending = false;
});

describe('OverviewTabs', () => {
  it('links to each tab, keeping the period, and marks the open one', () => {
    render(<OverviewTabs role="SUPER_ADMIN" current="sales" range="7d" />);

    expect(screen.getByRole('navigation', { name: 'Overview sections' })).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Today', '/admin?range=7d'],
      ['To send', '/admin?tab=queue&range=7d'],
      ['Stock', '/admin?tab=stock&range=7d'],
      ['Sales', '/admin?tab=sales&range=7d'],
      ['Profit', '/admin?tab=profit&range=7d'],
      ['Products', '/admin?tab=products&range=7d'],
      ['Customers', '/admin?tab=customers&range=7d'],
      ['Team', '/admin?tab=team&range=7d'],
      ['Activity', '/admin?tab=activity&range=7d'],
    ]);
    expect(
      links
        .filter((link) => link.getAttribute('aria-current') === 'page')
        .map((link) => link.textContent),
    ).toEqual(['Sales']);
  });

  it('is left out for a role with a single tab', () => {
    const { container } = render(<OverviewTabs role="SUPPORT" current="today" range="30d" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says a tab is loading while its link is on the way', () => {
    linkStatus.pending = true;
    render(<OverviewTabs role="WAREHOUSE" current="today" range="30d" />);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Loading');
  });
});
