import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const NOT_FOUND = new Error('NEXT_NOT_FOUND');

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
  usePathname: () => '/admin/catalog',
}));
vi.mock('../../../lib/admin/session', () => ({ requireStaff: vi.fn() }));
vi.mock('../../../lib/admin/catalog/api', () => ({
  listStaffProducts: vi.fn(),
  listStaffCategories: vi.fn(),
  getStaffProduct: vi.fn(),
}));
vi.mock('../../../lib/admin/catalog/actions', () => ({}));

const { default: CatalogPage, metadata: catalogMetadata } =
  await import('../(portal)/catalog/page');
const { default: NewProductPage, metadata: newMetadata } =
  await import('../(portal)/catalog/new/page');
const { default: ProductPage, generateMetadata } = await import('../(portal)/catalog/[id]/page');
const { default: CategoriesPage, metadata: categoriesMetadata } =
  await import('../(portal)/catalog/categories/page');
const { default: ImportPage, metadata: importMetadata } =
  await import('../(portal)/catalog/import/page');
const { ProductsView } = await import('../../../components/admin/catalog/ProductsView');
const { ProductEditView } = await import('../../../components/admin/catalog/ProductEditView');
const { CategoriesView } = await import('../../../components/admin/catalog/CategoriesView');
const { ProductForm } = await import('../../../components/admin/catalog/ProductForm');
const { ImportForm } = await import('../../../components/admin/catalog/ImportForm');
const { requireStaff } = await import('../../../lib/admin/session');
const { listStaffProducts, listStaffCategories, getStaffProduct } =
  await import('../../../lib/admin/catalog/api');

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
const PAGE = {
  ok: true as const,
  data: {
    items: [],
    meta: { page: 1, limit: 20, totalItems: 0, totalPages: 0, hasNextPage: false },
  },
};
const CATEGORY = {
  id: 'c1',
  slug: 'dates',
  nameEn: 'Dates',
  nameBn: 'খেজুর',
  parentId: null,
  imageUrl: null,
  sortOrder: 0,
  isActive: true,
  productCount: 1,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireStaff).mockResolvedValue(staff('MARKETING') as never);
  vi.mocked(listStaffCategories).mockResolvedValue({ ok: true, data: [CATEGORY] });
});

describe('catalog page', () => {
  it('is gated to the catalog roles, returning to the filtered list', async () => {
    vi.mocked(listStaffProducts).mockResolvedValue(PAGE);

    const page = (await CatalogPage(
      search({ status: 'DRAFT', search: 'ajwa', page: '2' }),
    )) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith(
      '/admin/catalog?status=DRAFT&search=ajwa&page=2',
      ROLES,
    );
    expect(listStaffProducts).toHaveBeenCalledWith({ page: 2, status: 'DRAFT', search: 'ajwa' });
    expect(page.type).toBe(ProductsView);
    expect(page.props.result).toBe(PAGE);
    expect(page.props.query).toEqual({ page: 2, status: 'DRAFT', search: 'ajwa' });
    expect(page.props.categories).toEqual([CATEGORY]);
  });

  it('works without any query', async () => {
    vi.mocked(listStaffProducts).mockResolvedValue(PAGE);

    await CatalogPage({});

    expect(requireStaff).toHaveBeenCalledWith('/admin/catalog', ROLES);
    expect(listStaffProducts).toHaveBeenCalledWith({ page: 1 });
  });

  it('passes no categories when they cannot be loaded, and the failed list on', async () => {
    const failed = { ok: false as const, status: 503 };
    vi.mocked(listStaffProducts).mockResolvedValue(failed);
    vi.mocked(listStaffCategories).mockResolvedValue({ ok: false, status: 503 });

    const page = (await CatalogPage(search({}))) as AnyElement;

    expect(page.props.result).toBe(failed);
    expect(page.props.categories).toEqual([]);
  });

  it('titles the tab Catalog', () => {
    expect(catalogMetadata).toEqual({ title: 'Catalog' });
  });
});

describe('new product page', () => {
  it('is gated to the catalog roles and gives the form the categories', async () => {
    const page = (await NewProductPage()) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/catalog/new', ROLES);
    const section = (page.props.children as AnyElement[])[1]!;
    const form = section.props.children as AnyElement;
    expect(form.type).toBe(ProductForm);
    expect(form.props.categories).toEqual([CATEGORY]);
    expect(form.props.product).toBeUndefined();
  });

  it('gives the form no categories when they cannot be loaded', async () => {
    vi.mocked(listStaffCategories).mockResolvedValue({ ok: false, status: 503 });

    const page = (await NewProductPage()) as AnyElement;

    const section = (page.props.children as AnyElement[])[1]!;
    expect((section.props.children as AnyElement).props.categories).toEqual([]);
  });

  it('titles the tab New product', () => {
    expect(newMetadata).toEqual({ title: 'New product' });
  });
});

describe('product page', () => {
  const params = { params: Promise.resolve({ id: 'p1' }) };
  const PRODUCT = { ok: true as const, data: { id: 'p1', nameEn: 'Ajwa Dates' } as never };

  beforeEach(() => {
    vi.mocked(getStaffProduct).mockResolvedValue(PRODUCT);
  });

  it('is gated to the catalog roles and loads the product with the categories', async () => {
    const page = (await ProductPage(params)) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/catalog/p1', ROLES);
    expect(getStaffProduct).toHaveBeenCalledWith('p1');
    expect(page.type).toBe(ProductEditView);
    expect(page.props.product).toBe(PRODUCT.data);
    expect(page.props.categories).toEqual([CATEGORY]);
  });

  it.each([404, 400])('is the portal’s 404 when the API answers %i', async (status) => {
    vi.mocked(getStaffProduct).mockResolvedValue({ ok: false, status });

    await expect(ProductPage(params)).rejects.toBe(NOT_FOUND);
  });

  it('shows an error alert, not a 404, when the API is down', async () => {
    vi.mocked(getStaffProduct).mockResolvedValue({ ok: false, status: 503 });

    const page = (await ProductPage(params)) as AnyElement;

    expect(page.props.role).toBe('alert');
    expect(page.props.children).toBe('This product could not be loaded just now.');
  });

  it('gives the view no categories when they cannot be loaded', async () => {
    vi.mocked(listStaffCategories).mockResolvedValue({ ok: false, status: 503 });

    const page = (await ProductPage(params)) as AnyElement;

    expect(page.props.categories).toEqual([]);
  });

  it('titles the tab with the product name, and leaves it alone when unloadable', async () => {
    await expect(generateMetadata(params)).resolves.toEqual({ title: 'Ajwa Dates' });

    vi.mocked(getStaffProduct).mockResolvedValue({ ok: false, status: 404 });
    await expect(generateMetadata(params)).resolves.toEqual({});
  });
});

describe('categories page', () => {
  it('is gated to the catalog roles and hands the view the load result', async () => {
    const page = (await CategoriesPage()) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/catalog/categories', ROLES);
    expect(page.type).toBe(CategoriesView);
    expect(page.props.result).toEqual({ ok: true, data: [CATEGORY] });
  });

  it('hands over a failed load too, for the view’s alert', async () => {
    vi.mocked(listStaffCategories).mockResolvedValue({ ok: false, status: 503 });

    const page = (await CategoriesPage()) as AnyElement;

    expect(page.props.result).toEqual({ ok: false, status: 503 });
  });

  it('titles the tab Categories', () => {
    expect(categoriesMetadata).toEqual({ title: 'Categories' });
  });
});

describe('import page', () => {
  it('is gated to the catalog roles and shows the import form', async () => {
    const page = (await ImportPage()) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/catalog/import', ROLES);
    const section = (page.props.children as AnyElement[])[2]!;
    expect((section.props.children as AnyElement).type).toBe(ImportForm);
  });

  it('titles the tab Import products', () => {
    expect(importMetadata).toEqual({ title: 'Import products' });
  });
});
