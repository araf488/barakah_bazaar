import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import { line } from './fixtures';

vi.mock('../../../../lib/admin/stock/actions', () => ({
  adjustStockAction: vi.fn(),
  writeOffBatchAction: vi.fn(),
}));

const actions = await import('../../../../lib/admin/stock/actions');
const { AdjustForm } = await import('../AdjustForm');
const { NoticeArea } = await import('../NoticeArea');
const { WriteOffControls } = await import('../WriteOffControls');

const DONE = { status: 'done', at: 1 } as const;
const REFUSED = { status: 'error', message: 'Not that.', at: 1 } as const;
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const sent = (action: typeof actions.adjustStockAction) =>
  Object.fromEntries(vi.mocked(action).mock.calls[0]![1]);

beforeEach(() => vi.clearAllMocks());

describe('AdjustForm', () => {
  const fillIn = () => {
    type('What happened', 'damaged');
    type('How many units', '3');
    type('Why', 'Leaked');
  };

  it('asks what happened in words, with nothing chosen', () => {
    renderWithIntl(<AdjustForm line={line()} />);

    const what = screen.getByLabelText('What happened');
    expect(what).toHaveValue('');
    expect(
      within(what)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      'Choose one',
      'Counted fewer than shown',
      'Counted more than shown',
      'Damaged',
      'Expired',
      'Returned by a customer',
    ]);
  });

  it('sends the correction, then empties so it cannot be sent twice', async () => {
    vi.mocked(actions.adjustStockAction).mockResolvedValue(DONE);
    renderWithIntl(<AdjustForm line={line({ variantId: 'v7', warehouseId: 'h9' })} />);
    fillIn();
    press('Save count');

    expect(await screen.findByRole('status')).toHaveTextContent('Count corrected.');
    expect(sent(actions.adjustStockAction)).toEqual({
      warehouseId: 'h9',
      variantId: 'v7',
      change: 'damaged',
      quantity: '3',
      note: 'Leaked',
    });
    await waitFor(() => expect(screen.getByLabelText('How many units')).toHaveValue(''));
    expect(screen.getByLabelText('What happened')).toHaveValue('');
    expect(screen.getByLabelText('Why')).toHaveValue('');
  });

  it('keeps what was typed after a refusal', async () => {
    vi.mocked(actions.adjustStockAction).mockResolvedValue(REFUSED);
    renderWithIntl(<AdjustForm line={line()} />);
    fillIn();
    press('Save count');

    expect(await screen.findByRole('alert')).toHaveTextContent('Not that.');
    expect(screen.getByLabelText('What happened')).toHaveValue('damaged');
    expect(screen.getByLabelText('Why')).toHaveValue('Leaked');
  });
});

describe('WriteOffControls', () => {
  const names = { batch: 'Lot LOT-7', pack: '500g pack', hub: 'DHK-GUL' };
  const show = (isExpired: boolean) =>
    renderWithIntl(
      <NoticeArea>
        <WriteOffControls batchId="b7" left={1200} isExpired={isExpired} names={names} />
      </NoticeArea>,
    );
  const ALL = 'Write off all 1,200 of Lot LOT-7, 500g pack at DHK-GUL';

  it('writes off an expired batch in one click, and moves focus to the word that it is done', async () => {
    vi.mocked(actions.writeOffBatchAction).mockResolvedValue(DONE);
    show(true);
    press(ALL);

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Written off: Lot LOT-7, 500g pack at DHK-GUL.');
    // Focus moves in an effect, a moment after the words appear.
    await waitFor(() => expect(status).toHaveFocus());
    expect(sent(actions.writeOffBatchAction)).toEqual({
      batchId: 'b7',
      reason: 'EXPIRY',
      all: '1',
    });
  });

  it('has no one-click button for a batch in date', () => {
    show(false);

    expect(screen.queryByRole('button', { name: /^Write off all/ })).toBeNull();
    expect(screen.getByLabelText('Reason')).toHaveValue('DAMAGE');
  });

  it('writes off part of a batch, then empties the form', async () => {
    vi.mocked(actions.writeOffBatchAction).mockResolvedValue(DONE);
    show(true);
    expect(screen.getByLabelText('Reason')).toHaveValue('EXPIRY');
    expect(screen.getByLabelText('How many units')).toHaveAccessibleDescription(
      '1,200 left in this batch.',
    );
    type('Reason', 'DAMAGE');
    type('How many units', '2');
    type('Note (optional)', 'Leaked');
    press('Write off');

    expect(await screen.findByRole('status')).toBeInTheDocument();
    expect(sent(actions.writeOffBatchAction)).toEqual({
      batchId: 'b7',
      reason: 'DAMAGE',
      quantity: '2',
      note: 'Leaked',
    });
    await waitFor(() => expect(screen.getByLabelText('How many units')).toHaveValue(''));
  });

  it('shows a refusal beside the control that was used, and nothing above the list', async () => {
    vi.mocked(actions.writeOffBatchAction).mockResolvedValue(REFUSED);
    show(true);
    press(ALL);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Not that.');
    expect(alert.closest('form')).toBe(screen.getByRole('button', { name: ALL }).closest('form'));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('keeps the message when the batch leaves the list', async () => {
    vi.mocked(actions.writeOffBatchAction).mockResolvedValue(DONE);
    const { rerender } = show(true);
    press(ALL);
    await screen.findByRole('status');
    rerender(<NoticeArea>nothing left</NoticeArea>);

    expect(screen.getByRole('status')).toHaveTextContent('Written off: Lot LOT-7');
  });
});
