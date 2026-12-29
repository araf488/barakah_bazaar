import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import { line } from './fixtures';

vi.mock('../../../../lib/admin/stock/actions', () => ({
  setLowLevelAction: vi.fn(),
  setBatchCostAction: vi.fn(),
}));

const actions = await import('../../../../lib/admin/stock/actions');
const { LowLevelForm } = await import('../LowLevelForm');
const { BatchCostForm } = await import('../BatchCostForm');

const LEVEL = 'Units left that count as low';
const COST = 'Purchase cost of one unit (taka)';
const sent = (action: unknown) =>
  Object.fromEntries(vi.mocked(action as (p: unknown, f: FormData) => unknown).mock.calls[0]![1]);
const typeAndSave = (label: string, value: string, button: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: button }));
};

beforeEach(() => vi.clearAllMocks());

describe('LowLevelForm', () => {
  it.each([
    [null, ''],
    [0, '0'],
    [12, '12'],
  ])('starts a level of %j at %j', (reorderLevel, value) => {
    renderWithIntl(<LowLevelForm line={line({ reorderLevel })} />);

    expect(screen.getByLabelText(LEVEL)).toHaveValue(value);
    expect(screen.getByLabelText(LEVEL)).toHaveAccessibleDescription(
      '0 turns the alert off. Leave it empty for the default, 5.',
    );
  });

  it('sends the level for its pack and hub, and says it is saved', async () => {
    vi.mocked(actions.setLowLevelAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<LowLevelForm line={line({ variantId: 'v7', warehouseId: 'h9' })} />);
    typeAndSave(LEVEL, '20', 'Save level');

    expect(await screen.findByRole('status')).toHaveTextContent('Level saved.');
    expect(sent(actions.setLowLevelAction)).toEqual({
      warehouseId: 'h9',
      variantId: 'v7',
      level: '20',
    });
  });

  it('keeps what was typed after a refusal', async () => {
    vi.mocked(actions.setLowLevelAction).mockResolvedValue({
      status: 'error',
      message: 'Not that.',
      at: 1,
    });
    renderWithIntl(<LowLevelForm line={line()} />);
    typeAndSave(LEVEL, '-4', 'Save level');

    expect(await screen.findByRole('alert')).toHaveTextContent('Not that.');
    expect(screen.getByLabelText(LEVEL)).toHaveValue('-4');
  });
});

describe('BatchCostForm', () => {
  it('starts from the cost in taka, or empty when it is not known', () => {
    const { unmount } = renderWithIntl(<BatchCostForm batchId="b1" unitCostPoysha={45050} />);
    expect(screen.getByLabelText(COST)).toHaveValue('450.50');
    unmount();

    renderWithIntl(<BatchCostForm batchId="b1" unitCostPoysha={null} />);
    expect(screen.getByLabelText(COST)).toHaveValue('');
  });

  it('shows a cost of nothing as 0.00, not as unknown', () => {
    renderWithIntl(<BatchCostForm batchId="b1" unitCostPoysha={0} />);

    expect(screen.getByLabelText(COST)).toHaveValue('0.00');
  });

  it('sends the typed taka for its batch, once', async () => {
    vi.mocked(actions.setBatchCostAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<BatchCostForm batchId="b7" unitCostPoysha={null} />);
    typeAndSave(COST, '450.50', 'Save cost');

    expect(await screen.findByRole('status')).toHaveTextContent('Cost saved.');
    await waitFor(() => expect(actions.setBatchCostAction).toHaveBeenCalledTimes(1));
    expect(sent(actions.setBatchCostAction)).toEqual({ batchId: 'b7', cost: '450.50' });
  });

  it('keeps what was typed after a refusal', async () => {
    vi.mocked(actions.setBatchCostAction).mockResolvedValue({
      status: 'error',
      message: 'Not that.',
      at: 1,
    });
    renderWithIntl(<BatchCostForm batchId="b1" unitCostPoysha={100} />);
    typeAndSave(COST, 'abc', 'Save cost');

    expect(await screen.findByRole('alert')).toHaveTextContent('Not that.');
    expect(screen.getByLabelText(COST)).toHaveValue('abc');
  });
});
