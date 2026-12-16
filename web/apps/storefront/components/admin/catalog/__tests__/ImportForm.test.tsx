import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';

vi.mock('../../../../lib/admin/catalog/actions', () => ({ importAction: vi.fn() }));

const actions = await import('../../../../lib/admin/catalog/actions');
const { ImportForm } = await import('../ImportForm');

const sent = (call = 0) =>
  Object.fromEntries(
    vi.mocked(actions.importAction as (p: unknown, f: FormData) => unknown).mock.calls[
      call
    ]![1] as FormData,
  );
const CSV = 'slug,nameEn\najwa,Ajwa';
const REPORT = {
  status: 'report' as const,
  dryRun: true,
  applied: false,
  totalRows: 2,
  productsCreated: 1,
  variantsCreated: 2,
  issues: [],
  csv: CSV,
  at: 1,
};
const paste = (text: string) =>
  fireEvent.change(screen.getByLabelText('Or paste the CSV text'), { target: { value: text } });
const check = () => fireEvent.click(screen.getByRole('button', { name: 'Check the file' }));

beforeEach(() => vi.clearAllMocks());

describe('ImportForm', () => {
  it('lists the required columns and says prices are in poysha', () => {
    renderWithIntl(<ImportForm />);

    expect(
      screen.getByText(
        'Required columns: slug, nameEn, nameBn, categorySlug, sku, variantNameEn, variantNameBn, pricePoysha, unitLabel. Prices are in poysha: ৳125 is 12500.',
      ),
    ).toBeInTheDocument();
  });

  it('sends the pasted text to be checked, not imported', async () => {
    vi.mocked(actions.importAction).mockResolvedValue(REPORT);
    renderWithIntl(<ImportForm />);
    paste(CSV);
    check();

    await waitFor(() => expect(actions.importAction).toHaveBeenCalled());
    expect(sent()).toEqual({ csv: CSV, mode: 'check' });
  });

  it('lists each problem with its line and column', async () => {
    vi.mocked(actions.importAction).mockResolvedValue({
      ...REPORT,
      issues: [
        { line: 3, column: 'sku', message: 'SKU is required.' },
        { line: 5, column: null, message: 'The slug is already used.' },
      ],
    });
    renderWithIntl(<ImportForm />);
    paste(CSV);
    check();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'The file has 2 problems. Fix them and check again; nothing was saved.',
    );
    const items = within(alert).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Line 3, sku: SKU is required.',
      'Line 5: The slug is already used.',
    ]);
    expect(screen.queryByRole('button', { name: /^Import/ })).toBeNull();
  });

  it('offers to import a clean file, and imports the same text', async () => {
    vi.mocked(actions.importAction)
      .mockResolvedValueOnce(REPORT)
      .mockResolvedValueOnce({ ...REPORT, dryRun: false, applied: true, at: 2 });
    renderWithIntl(<ImportForm />);
    paste(CSV);
    check();

    expect(await screen.findByRole('status')).toHaveTextContent(
      'All 2 rows are ready: 1 products with 2 variants. Nothing is saved yet.',
    );
    paste('something else typed after checking');
    fireEvent.click(screen.getByRole('button', { name: 'Import 2 rows' }));

    await waitFor(() => expect(actions.importAction).toHaveBeenCalledTimes(2));
    expect(sent(1)).toEqual({ csv: CSV, mode: 'apply' });
    expect(await screen.findByText(/^Imported 1 products with 2 variants\./)).toHaveTextContent(
      'Imported 1 products with 2 variants. They are drafts until published.',
    );
    expect(screen.queryByRole('button', { name: /^Import/ })).toBeNull();
  });

  it('shows the answer when the check itself is refused', async () => {
    vi.mocked(actions.importAction).mockResolvedValue({
      status: 'error',
      message: 'Choose a CSV file or paste its text.',
      at: 1,
    });
    renderWithIntl(<ImportForm />);
    check();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Choose a CSV file or paste its text.',
    );
  });

  it('fills the text from a chosen file', async () => {
    renderWithIntl(<ImportForm />);
    const input = screen.getByLabelText('CSV file');

    fireEvent.change(input, {
      target: { files: [new File([CSV], 'products.csv', { type: 'text/csv' })] },
    });

    await waitFor(() => expect(screen.getByLabelText('Or paste the CSV text')).toHaveValue(CSV));
  });

  it('refuses a file over 1 MB without reading it or calling the API', async () => {
    renderWithIntl(<ImportForm />);
    const big = new File(['a'.repeat(1_000_001)], 'big.csv', { type: 'text/csv' });

    fireEvent.change(screen.getByLabelText('CSV file'), { target: { files: [big] } });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The file is over 1 MB. Split it into smaller files.',
    );
    expect(screen.getByLabelText('Or paste the CSV text')).toHaveValue('');
    expect(actions.importAction).not.toHaveBeenCalled();
  });

  it('accepts a file of exactly 1,000,000 bytes', async () => {
    renderWithIntl(<ImportForm />);
    const edge = new File(['a'.repeat(1_000_000)], 'edge.csv', { type: 'text/csv' });

    fireEvent.change(screen.getByLabelText('CSV file'), { target: { files: [edge] } });

    await waitFor(() =>
      expect(screen.getByLabelText('Or paste the CSV text')).toHaveValue('a'.repeat(1_000_000)),
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('clears the file error when a good file follows', async () => {
    renderWithIntl(<ImportForm />);
    const big = new File(['a'.repeat(1_000_001)], 'big.csv', { type: 'text/csv' });
    fireEvent.change(screen.getByLabelText('CSV file'), { target: { files: [big] } });
    await screen.findByRole('alert');

    fireEvent.change(screen.getByLabelText('CSV file'), {
      target: { files: [new File([CSV], 'ok.csv', { type: 'text/csv' })] },
    });

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
