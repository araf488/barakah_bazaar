import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const linkStatus = vi.hoisted(() => ({ pending: false }));
vi.mock('next/link', async (original) => ({
  ...(await original<typeof import('next/link')>()),
  useLinkStatus: () => linkStatus,
}));

const { RangePicker } = await import('../RangePicker');

beforeEach(() => {
  linkStatus.pending = false;
});

describe('RangePicker', () => {
  it('links to each period and marks the one shown', () => {
    render(<RangePicker tab="sales" range="7d" />);

    expect(screen.getByRole('navigation', { name: 'Period' })).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Today', '/admin?tab=sales&range=today'],
      ['7 days', '/admin?tab=sales&range=7d'],
      ['30 days', '/admin?tab=sales'],
      ['90 days', '/admin?tab=sales&range=90d'],
    ]);
    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual([
      null,
      'true',
      null,
      null,
    ]);
  });

  it('says a period is loading while its link is on the way', () => {
    linkStatus.pending = true;
    render(<RangePicker tab="team" range="30d" />);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Loading');
  });
});
