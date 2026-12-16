import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/reviews' }));
vi.mock('../../../lib/admin/session', () => ({ requireStaff: vi.fn() }));
vi.mock('../../../lib/admin/reviews/api', () => ({ listStaffReviews: vi.fn() }));
vi.mock('../../../lib/admin/reviews/actions', () => ({}));

const { default: ReviewsPage, metadata: reviewsMetadata } =
  await import('../(portal)/reviews/page');
const { ReviewsView } = await import('../../../components/admin/reviews/ReviewsView');
const { requireStaff } = await import('../../../lib/admin/session');
const { listStaffReviews } = await import('../../../lib/admin/reviews/api');

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;
const ROLES = ['SUPER_ADMIN', 'MARKETING'];
const search = (values: Record<string, string>) => ({ searchParams: Promise.resolve(values) });
const staff = (role: string) => ({
  id: 'u1',
  email: 's@b.test',
  fullName: 'S',
  phoneVerified: false,
  role,
  createdAt: '2026-11-01',
});
const PAGE = { ok: true as const, data: { items: [], total: 0, page: 1, pageSize: 20 } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireStaff).mockResolvedValue(staff('MARKETING') as never);
  vi.mocked(listStaffReviews).mockResolvedValue(PAGE);
});

describe('reviews page', () => {
  it('is gated to the catalog roles, returning to the filtered queue', async () => {
    const page = (await ReviewsPage(search({ status: 'ALL', page: '2' }))) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/reviews?status=ALL&page=2', ROLES);
    expect(listStaffReviews).toHaveBeenCalledWith('ALL', 2);
    expect(page.type).toBe(ReviewsView);
    expect(page.props.result).toBe(PAGE);
    expect(page.props.query).toEqual({ filter: 'ALL', page: 2 });
    expect(page.props.moderated).toBeNull();
  });

  it('opens on the waiting queue without any query', async () => {
    const page = (await ReviewsPage({})) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/reviews', ROLES);
    expect(listStaffReviews).toHaveBeenCalledWith('PENDING', 1);
    expect(page.props.query).toEqual({ filter: 'PENDING', page: 1 });
  });

  it('passes the decision just made through, and ignores an unknown one', async () => {
    const decided = (await ReviewsPage(search({ moderated: 'reject' }))) as AnyElement;
    expect(decided.props.moderated).toBe('reject');

    const unknown = (await ReviewsPage(search({ moderated: 'approve' }))) as AnyElement;
    expect(unknown.props.moderated).toBeNull();
  });

  it('hands over a failed load too, for the view’s alert', async () => {
    const failed = { ok: false as const, status: 503 };
    vi.mocked(listStaffReviews).mockResolvedValue(failed);

    const page = (await ReviewsPage(search({}))) as AnyElement;

    expect(page.props.result).toBe(failed);
  });

  it('titles the tab Reviews', () => {
    expect(reviewsMetadata).toEqual({ title: 'Reviews' });
  });
});
