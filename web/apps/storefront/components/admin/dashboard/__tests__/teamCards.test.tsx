import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { ActivityPage, StaffReport } from '../../../../lib/admin/dashboard/api';
import type { FeedQuery } from '../../../../lib/admin/dashboard/query';
import { ActivityFeed, ActivityFilters } from '../ActivityFeed';
import { OrderSpeedCard } from '../OrderSpeedCard';
import { SecurityCard } from '../SecurityCard';
import { TeamNowCard } from '../TeamNowCard';
import { activity, activityPage, idle, member, NOW, staffReport } from './fixtures';

const KARIM = '7d3f3f0e-6f0a-4c53-9f0e-0c9a4b6f3a11';
const rows = () => screen.getAllByRole('listitem').map((row) => row.textContent);

describe('team now', () => {
  it('says who is here and what each did today', () => {
    render(
      <TeamNowCard
        range="30d"
        now={NOW}
        team={[
          member(),
          idle({ id: 'u-2', name: 'Nadia', role: 'SUPPORT', mfaEnabled: false }),
          idle({ id: 'u-3', name: 'Sumon', lastActiveAt: '2026-12-26T04:42:00.000Z' }),
        ]}
      />,
    );

    expect(rows()).toEqual([
      'Karim Ali, see activityActive nowOperations3 order updates, 1 payment today',
      'Nadia, see activityNever signed inSupport, two-step sign-in is offNothing done yet today',
      'Sumon, see activityActive 26 Dec, 10:42 amOperationsNothing done yet today',
    ]);
  });

  it('opens a person’s activity, keeping the period', () => {
    render(<TeamNowCard range="7d" now={NOW} team={[member()]} />);
    expect(screen.getByRole('link', { name: /Karim Ali/ })).toHaveAttribute(
      'href',
      `/admin?tab=activity&range=7d&staff=${KARIM}#activity`,
    );
  });
});

describe('order speed', () => {
  const draw = (speed: Partial<StaffReport['speed']> = {}) => {
    const report = staffReport();
    render(<OrderSpeedCard report={{ ...report, speed: { ...report.speed, ...speed } }} />);
  };
  const waits = () => screen.getAllByRole('definition').map((wait) => wait.textContent);

  it('gives both waits, over the period, and who moved what', () => {
    draw();

    expect(waits()).toEqual(['14 min', '1 h 35 min']);
    expect(screen.getByText(/^Last 30 days\. Half of the orders/)).toBeInTheDocument();
    const table = within(screen.getByRole('table', { name: 'Orders moved by each person' }));
    expect(table.getAllByRole('row').map((row) => row.textContent)).toEqual([
      'NameConfirmedSent out',
      'Karim Ali129',
    ]);
  });

  it('says None for a step nobody took', () => {
    draw({ dispatchMinutes: null });
    expect(waits()).toEqual(['14 min', 'None']);
  });

  it('says so when staff moved nothing', () => {
    draw({ confirmMinutes: null, dispatchMinutes: null, perStaff: [] });
    expect(
      screen.getByText('Staff did not confirm or send out any orders in the last 30 days.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});

describe('security', () => {
  it('counts each thing to watch, zeros included, and opens the sign-ins', () => {
    render(<SecurityCard security={staffReport().security} range="7d" />);

    const names = screen.getAllByRole('term').map((term) => term.textContent);
    const counts = screen.getAllByRole('definition').map((count) => count.textContent);
    expect(names.map((name, index) => [name, counts[index]])).toEqual([
      ['Failed sign-ins', '2'],
      ['Wrong two-step codes', '0'],
      ['Sign-ins on a new device', '1'],
      ['Two-step rule turned off', '0'],
      ['Other sign-in settings changed', '0'],
      ['Open staff invitations', '1'],
    ]);
    expect(screen.getByRole('link', { name: 'See sign-in activity' })).toHaveAttribute(
      'href',
      '/admin?tab=activity&range=7d&kind=sign-in#activity',
    );
  });
});

describe('activity', () => {
  const draw = (page: Partial<ActivityPage> = {}, feed: FeedQuery = {}) =>
    render(<ActivityFeed page={activityPage(page)} range="7d" feed={feed} now={NOW} />);
  const pageLinks = () =>
    screen
      .queryAllByRole('link')
      .filter((link) => link.closest('nav'))
      .map((link) => [link.textContent, link.getAttribute('href')]);

  it('says who did what, to what, and when, linking to it', () => {
    draw({
      items: [
        activity({ at: '2026-12-28T04:30:00.000Z' }),
        activity({
          id: 'a-2',
          at: '2026-12-25T04:42:00.000Z',
          actorName: null,
          action: 'auth.login',
          targetType: 'Session',
          targetLabel: null,
        }),
      ],
    });

    expect(rows()).toEqual([
      'Karim Ali confirmed order BB-20261228-00004112 min ago',
      'A removed account signed in25 Dec, 10:42 am',
    ]);
    expect(screen.getByRole('link', { name: 'order BB-20261228-000041' })).toHaveAttribute(
      'href',
      '/admin/orders/o-1',
    );
    expect(screen.getByText('12 min ago')).toHaveAttribute('datetime', '2026-12-28T04:30:00.000Z');
  });

  it('pages on from the newest, keeping the filters', () => {
    draw({ nextCursor: 'next' }, { kind: 'orders' });
    expect(pageLinks()).toEqual([
      ['Older', '/admin?tab=activity&range=7d&kind=orders&after=next#activity'],
    ]);
  });

  it('offers both ways from the middle, and only back from the end', () => {
    const { unmount } = draw({ nextCursor: 'next' }, { cursor: 'here' });
    expect(pageLinks()).toEqual([
      ['Back to newest', '/admin?tab=activity&range=7d#activity'],
      ['Older', '/admin?tab=activity&range=7d&after=next#activity'],
    ]);
    unmount();

    draw({}, { cursor: 'here' });
    expect(pageLinks()).toEqual([['Back to newest', '/admin?tab=activity&range=7d#activity']]);
  });

  it('has no page links when everything fits', () => {
    draw();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it.each([
    ['No staff activity yet.', {}],
    ['Nothing matches these filters.', { kind: 'stock' }],
    ['There is nothing older.', { kind: 'stock', cursor: 'here' }],
  ] as const)('says "%s"', (text, feed) => {
    draw({ items: [] }, feed);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('says which entries do not go back to the start', () => {
    draw();
    expect(
      screen.getByText(
        'Payments collected, refunds and review decisions are listed only from when this page was added.',
      ),
    ).toBeInTheDocument();
  });
});

describe('activity filters', () => {
  const draw = (feed: FeedQuery = {}) =>
    render(<ActivityFilters team={[member()]} range="7d" feed={feed} />);
  const select = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name });
  const options = (name: string) =>
    [...select(name).options].map(({ value, text }) => [value, text]);

  it('offers everyone on the team and every kind', () => {
    draw();

    expect(options('Staff member')).toEqual([
      ['', 'Everyone'],
      [KARIM, 'Karim Ali'],
    ]);
    expect(options('Kind')).toEqual([
      ['', 'Everything'],
      ['orders', 'Orders'],
      ['payments', 'Payments'],
      ['catalog', 'Catalog'],
      ['promotions', 'Promo codes'],
      ['reviews', 'Reviews'],
      ['stock', 'Stock'],
      ['staff', 'Staff and settings'],
      ['sign-in', 'Sign-ins'],
    ]);
    expect(screen.queryByRole('link', { name: 'Clear' })).not.toBeInTheDocument();
  });

  it('sends the choices and the period, and starts from the newest', () => {
    draw({ actorId: KARIM, kind: 'stock', cursor: 'here' });

    const form = select('Kind').form as HTMLFormElement;
    expect(form).toHaveAttribute('action', '/admin');
    expect(Object.fromEntries(new FormData(form))).toEqual({
      tab: 'activity',
      range: '7d',
      staff: KARIM,
      kind: 'stock',
    });
    expect(screen.getByRole('button', { name: 'Show' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Clear' })).toHaveAttribute(
      'href',
      '/admin?tab=activity&range=7d',
    );
  });

  it('keeps a chosen person who is not on the team any more', () => {
    draw({ actorId: '00000000-0000-4000-8000-000000000009' });
    expect(select('Staff member')).toHaveDisplayValue('Selected person');
  });

  it('follows the address when it changes', () => {
    const { rerender } = draw({ kind: 'stock' });
    rerender(<ActivityFilters team={[member()]} range="7d" feed={{}} />);
    expect(select('Kind')).toHaveDisplayValue('Everything');
  });
});
