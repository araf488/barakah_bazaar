import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import { category } from './fixtures';

vi.mock('../../../../lib/admin/catalog/actions', () => ({
  saveCategoryAction: vi.fn(),
  deactivateCategoryAction: vi.fn(),
  requestCategoryUploadAction: vi.fn(),
  setCategoryImageAction: vi.fn(),
  removeCategoryImageAction: vi.fn(),
}));

const actions = await import('../../../../lib/admin/catalog/actions');
const { CategoriesView, treeOrder } = await import('../CategoriesView');
const { CategoryForm, DeactivateCategory } = await import('../CategoryForm');

const sent = (action: unknown) =>
  Object.fromEntries(vi.mocked(action as (p: unknown, f: FormData) => unknown).mock.calls[0]![1]);
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => vi.clearAllMocks());

describe('treeOrder', () => {
  const at = (id: string, parentId: string | null = null) => category({ id, nameEn: id, parentId });
  const shape = (categories: ReturnType<typeof category>[]) =>
    treeOrder(categories).map(({ category: c, depth }) => `${c.id}:${depth}`);

  it('nests each category under its parent, in the order given among siblings', () => {
    expect(shape([at('c', 'b'), at('d'), at('b', 'a'), at('a'), at('e', 'a')])).toEqual([
      'd:0',
      'a:0',
      'b:1',
      'c:2',
      'e:1',
    ]);
  });

  it('puts a category whose parent is missing at the top', () => {
    expect(shape([at('a'), at('orphan', 'gone'), at('kid', 'orphan')])).toEqual([
      'a:0',
      'orphan:0',
      'kid:1',
    ]);
  });

  it('still lists categories caught in a loop of parents, at the end', () => {
    expect(shape([at('x', 'y'), at('a'), at('y', 'x'), at('z', 'z')])).toEqual([
      'a:0',
      'x:0',
      'y:0',
      'z:0',
    ]);
  });

  it('is empty for no categories', () => {
    expect(treeOrder([])).toEqual([]);
  });
});

describe('CategoriesView', () => {
  const list = [
    category({ id: 'a', nameEn: 'Dates', nameBn: 'খেজুর', productCount: 3 }),
    category({ id: 'b', nameEn: 'Ajwa', parentId: 'a', productCount: 1 }),
    category({ id: 'c', nameEn: 'Retired', isActive: false, productCount: 0 }),
  ];

  it('lists each category under its parent with its count and a switched-off flag', () => {
    renderWithIntl(<CategoriesView result={{ ok: true, data: list }} />);

    const dates = screen.getByText('Dates', { selector: 'span' }).closest('li')!;
    expect(within(dates).getByText('3 products')).toBeInTheDocument();
    expect(within(dates).getByText('খেজুর')).toHaveAttribute('lang', 'bn');
    const ajwa = screen.getByText('Ajwa', { selector: 'span' }).closest('li')!;
    expect(ajwa).toHaveClass('pl-4');
    expect(dates).not.toHaveClass('pl-4');
    const retired = screen.getByText('Retired', { selector: 'span' }).closest('li')!;
    expect(within(retired).getByText('Switched off')).toBeInTheDocument();
    expect(screen.getAllByText('Switched off')).toHaveLength(1);
  });

  it('offers to switch off only the active ones', () => {
    renderWithIntl(<CategoriesView result={{ ok: true, data: list }} />);

    expect(screen.getAllByRole('button', { name: 'Switch off', hidden: true })).toHaveLength(2);
  });

  it('has the tabs and a form to add a category', () => {
    renderWithIntl(<CategoriesView result={{ ok: true, data: list }} />);

    expect(screen.getByRole('link', { name: 'Categories' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('heading', { name: 'Add a category' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add category' })).toBeInTheDocument();
  });

  it('has a picture section for each category, and says a new one gets its picture later', () => {
    renderWithIntl(<CategoriesView result={{ ok: true, data: list }} />);

    expect(screen.getAllByLabelText('Picture file (JPEG, PNG or WebP)')).toHaveLength(3);
    expect(
      screen.getByText(
        'To give it a picture, add the category first, then open it in the list above.',
      ),
    ).toBeInTheDocument();
  });

  it('says there are no categories yet', () => {
    renderWithIntl(<CategoriesView result={{ ok: true, data: [] }} />);

    expect(screen.getByText('No categories yet.')).toBeInTheDocument();
  });

  it('shows an alert, not the empty message, when the list cannot be loaded', () => {
    renderWithIntl(<CategoriesView result={{ ok: false, status: 503 }} />);

    expect(screen.getByRole('alert')).toHaveTextContent('Categories could not be loaded just now.');
    expect(screen.queryByText('No categories yet.')).toBeNull();
  });
});

describe('CategoryForm', () => {
  const cats = [category({ id: 'a', nameEn: 'Dates' }), category({ id: 'b', nameEn: 'Honey' })];

  it('adds a category from what was typed', async () => {
    vi.mocked(actions.saveCategoryAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<CategoryForm categories={cats} />);
    type('Name in English', 'Spices');
    type('Name in Bangla', 'মশলা');
    type('Slug', 'spices');
    type('Inside (optional)', 'b');
    type('Order in lists', '4');
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }));

    await waitFor(() => expect(actions.saveCategoryAction).toHaveBeenCalled());
    expect(sent(actions.saveCategoryAction)).toEqual({
      nameEn: 'Spices',
      nameBn: 'মশলা',
      slug: 'spices',
      parentId: 'b',
      sortOrder: '4',
    });
  });

  it('starts at the top level with order 0, and empties after an add', async () => {
    vi.mocked(actions.saveCategoryAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<CategoriesView result={{ ok: true, data: [] }} />);
    expect(screen.getByLabelText('Order in lists')).toHaveValue('0');
    expect(screen.getByLabelText('Inside (optional)')).toHaveValue('');
    type('Name in English', 'Spices');
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Category added.');
    await waitFor(() => expect(screen.getByLabelText('Name in English')).toHaveValue(''));
  });

  it('keeps what was typed after a refusal', async () => {
    vi.mocked(actions.saveCategoryAction).mockResolvedValue({
      status: 'error',
      message: 'That slug is already used.',
      at: 1,
    });
    renderWithIntl(<CategoryForm categories={cats} />);
    type('Slug', 'dates');
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('That slug is already used.');
    expect(screen.getByLabelText('Slug')).toHaveValue('dates');
  });

  it('edits with the category id, and cannot be put inside itself', async () => {
    vi.mocked(actions.saveCategoryAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(
      <CategoryForm
        categories={cats}
        category={category({
          id: 'b',
          nameEn: 'Honey',
          slug: 'honey',
          parentId: 'a',
          sortOrder: 2,
        })}
      />,
    );

    expect(
      within(screen.getByLabelText('Inside (optional)'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Top level', 'Dates']);
    expect(screen.getByLabelText('Inside (optional)')).toHaveValue('a');
    expect(screen.getByLabelText('Order in lists')).toHaveValue('2');
    fireEvent.click(screen.getByRole('button', { name: 'Save category' }));

    await waitFor(() => expect(actions.saveCategoryAction).toHaveBeenCalled());
    expect(sent(actions.saveCategoryAction)).toMatchObject({
      categoryId: 'b',
      slug: 'honey',
      parentId: 'a',
      sortOrder: '2',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Category saved.');
  });
});

describe('DeactivateCategory', () => {
  const dates = category({ id: 'a', nameEn: 'Dates' });

  it('asks first, naming the category, and sends nothing until confirmed', async () => {
    vi.mocked(actions.deactivateCategoryAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<DeactivateCategory category={dates} />);

    fireEvent.click(screen.getByRole('button', { name: 'Switch off' }));
    expect(actions.deactivateCategoryAction).not.toHaveBeenCalled();
    expect(
      screen.getByRole('group', { name: 'Switch off Dates? It disappears from the shop’s menus.' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Yes, switch off' }));
    await waitFor(() => expect(actions.deactivateCategoryAction).toHaveBeenCalled());
    expect(sent(actions.deactivateCategoryAction)).toEqual({ categoryId: 'a' });
    expect(await screen.findByRole('status')).toHaveTextContent('Category switched off.');
  });

  it('goes back on Keep it', () => {
    renderWithIntl(<DeactivateCategory category={dates} />);

    fireEvent.click(screen.getByRole('button', { name: 'Switch off' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));

    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.getByRole('button', { name: 'Switch off' })).toBeInTheDocument();
    expect(actions.deactivateCategoryAction).not.toHaveBeenCalled();
  });

  it('shows the API’s reason when live products block it', async () => {
    vi.mocked(actions.deactivateCategoryAction).mockResolvedValue({
      status: 'error',
      message: 'This category has live products.',
      at: 1,
    });
    renderWithIntl(<DeactivateCategory category={dates} />);

    fireEvent.click(screen.getByRole('button', { name: 'Switch off' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, switch off' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This category has live products.');
  });
});
