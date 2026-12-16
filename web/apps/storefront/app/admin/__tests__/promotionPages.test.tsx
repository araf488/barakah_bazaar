import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const NOT_FOUND = new Error('NEXT_NOT_FOUND');

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
  usePathname: () => '/admin/promotions',
}));
vi.mock('../../../lib/admin/session', () => ({ requireStaff: vi.fn() }));
vi.mock('../../../lib/admin/promotions/api', () => ({
  listStaffPromotions: vi.fn(),
  getStaffPromotion: vi.fn(),
}));
vi.mock('../../../lib/admin/promotions/actions', () => ({}));

const { default: PromotionsPage, metadata: promotionsMetadata } =
  await import('../(portal)/promotions/page');
const { default: NewPromotionPage, metadata: newMetadata } =
  await import('../(portal)/promotions/new/page');
const { default: PromotionPage, generateMetadata } =
  await import('../(portal)/promotions/[id]/page');
const { PromotionsView } = await import('../../../components/admin/promotions/PromotionsView');
const { PromotionEditView, NewPromotionView } =
  await import('../../../components/admin/promotions/PromotionEditView');
const { requireStaff } = await import('../../../lib/admin/session');
const { listStaffPromotions, getStaffPromotion } =
  await import('../../../lib/admin/promotions/api');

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
const PAGE = { ok: true as const, data: { items: [], total: 0, page: 1, pageSize: 50 } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireStaff).mockResolvedValue(staff('MARKETING') as never);
  vi.mocked(listStaffPromotions).mockResolvedValue(PAGE);
});

describe('promotions page', () => {
  it('is gated to the catalog roles, returning to the same page of the list', async () => {
    const page = (await PromotionsPage(search({ page: '2' }))) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/promotions?page=2', ROLES);
    expect(listStaffPromotions).toHaveBeenCalledWith(2);
    expect(page.type).toBe(PromotionsView);
    expect(page.props.result).toBe(PAGE);
    expect(page.props.page).toBe(2);
    expect(page.props.now).toBeInstanceOf(Date);
  });

  it('works without any query', async () => {
    await PromotionsPage({});

    expect(requireStaff).toHaveBeenCalledWith('/admin/promotions', ROLES);
    expect(listStaffPromotions).toHaveBeenCalledWith(1);
  });

  it('hands over a failed load too, for the view’s alert', async () => {
    const failed = { ok: false as const, status: 503 };
    vi.mocked(listStaffPromotions).mockResolvedValue(failed);

    const page = (await PromotionsPage(search({}))) as AnyElement;

    expect(page.props.result).toBe(failed);
  });

  it('titles the tab Promotions', () => {
    expect(promotionsMetadata).toEqual({ title: 'Promotions' });
  });
});

describe('new promotion page', () => {
  it('is gated to the catalog roles and shows the blank form', async () => {
    const page = (await NewPromotionPage()) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/promotions/new', ROLES);
    expect(page.type).toBe(NewPromotionView);
  });

  it('titles the tab New promo code', () => {
    expect(newMetadata).toEqual({ title: 'New promo code' });
  });
});

describe('promotion page', () => {
  const params = { params: Promise.resolve({ id: 'pr1' }) };
  const PROMOTION = { ok: true as const, data: { id: 'pr1', code: 'EID25' } as never };

  beforeEach(() => {
    vi.mocked(getStaffPromotion).mockResolvedValue(PROMOTION);
  });

  it('is gated to the catalog roles and loads the code', async () => {
    const page = (await PromotionPage(params)) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/promotions/pr1', ROLES);
    expect(getStaffPromotion).toHaveBeenCalledWith('pr1');
    expect(page.type).toBe(PromotionEditView);
    expect(page.props.promotion).toBe(PROMOTION.data);
    expect(page.props.now).toBeInstanceOf(Date);
  });

  it.each([404, 400])('is the portal’s 404 when the API answers %i', async (status) => {
    vi.mocked(getStaffPromotion).mockResolvedValue({ ok: false, status });

    await expect(PromotionPage(params)).rejects.toBe(NOT_FOUND);
  });

  it('shows an error alert, not a 404, when the API is down', async () => {
    vi.mocked(getStaffPromotion).mockResolvedValue({ ok: false, status: 503 });

    const page = (await PromotionPage(params)) as AnyElement;

    expect(page.props.role).toBe('alert');
    expect(page.props.children).toBe('This promo code could not be loaded. Try again in a moment.');
  });

  it('titles the tab with the code, and leaves it alone when unloadable', async () => {
    await expect(generateMetadata(params)).resolves.toEqual({ title: 'EID25' });

    vi.mocked(getStaffPromotion).mockResolvedValue({ ok: false, status: 404 });
    await expect(generateMetadata(params)).resolves.toEqual({});
  });
});
