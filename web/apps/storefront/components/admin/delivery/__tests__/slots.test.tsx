import { act, fireEvent, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import type { DeliverySlot } from '../../../../lib/admin/delivery/api';
import type { Hub } from '../../../../lib/admin/stock/api';
import { hub } from '../../stock/__tests__/fixtures';
import { slot } from './fixtures';

vi.mock('../../../../lib/admin/delivery/actions', () => ({
  createSlotAction: vi.fn(),
  updateSlotAction: vi.fn(),
  switchSlotAction: vi.fn(),
}));

const actions = await import('../../../../lib/admin/delivery/actions');
const { SlotsView } = await import('../SlotsView');
const { NewSlotView, SlotView } = await import('../SlotView');

const DONE = { status: 'done' as const, at: 1 };
const refused = (message: string) => ({ status: 'error' as const, message, at: 1 });
const UTTARA = hub({ id: 'h2', nameEn: 'Uttara Hub' });
const CLOSED = hub({ id: 'h3', nameEn: 'Old Hub', isActive: false });

beforeEach(() => vi.clearAllMocks());

const press = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};
const show = async (ui: ReactElement) => {
  const view = renderWithIntl(ui);
  await act(async () => {});
  return view;
};
const sentTo = (action: unknown) => {
  const data = vi.mocked(action as (...args: unknown[]) => unknown).mock.calls[0]![1] as FormData;
  return { ...Object.fromEntries(data), day: data.getAll('day') };
};

describe('SlotsView', () => {
  const list = (slots: DeliverySlot[], hubs: Hub[] = [hub()]) =>
    renderWithIntl(<SlotsView slots={{ ok: true, data: slots }} hubs={{ ok: true, data: hubs }} />);
  const NONE_ON = 'No slot is on, so customers of this hub can only order with no preferred time.';
  const hubs = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);

  it('says when each slot is, how many orders it takes and when ordering closes', () => {
    list([slot({ supportsPerishable: true, openOrders: 3 })]);

    const link = screen.getByRole('link', { name: /Morning/ });
    expect(link).toHaveAttribute('href', '/admin/delivery/slots/s1');
    expect(link).toHaveTextContent('9 am to 11 am');
    expect(link).toHaveTextContent('Every day');
    expect(link).toHaveTextContent('20 orders a day');
    expect(link).toHaveTextContent('3 orders to deliver');
    expect(link).toHaveTextContent('Ordering closes 1 h before it starts');
    expect(link).toHaveTextContent('Cold transport');
    expect(link).not.toHaveTextContent('Off');
    expect(screen.getByText('1 slot')).toBeInTheDocument();
    expect(screen.queryByText(NONE_ON)).not.toBeInTheDocument();
  });

  it('leaves out cold transport and open orders where there are none, and marks one off', () => {
    list([slot({ isActive: false })]);

    const link = screen.getByRole('link', { name: /Morning/ });
    expect(link).toHaveTextContent('Off');
    expect(link).not.toHaveTextContent('Cold transport');
    expect(link).not.toHaveTextContent('to deliver');
  });

  it('counts a single order still to deliver', () => {
    list([slot({ openOrders: 1 })]);
    expect(screen.getByRole('link', { name: /Morning/ })).toHaveTextContent('1 order to deliver');
  });

  it('puts each slot under its hub, in the order of the day', () => {
    list(
      [
        slot({ id: 'b', labelEn: 'Evening', startMinute: 1080, endMinute: 1200 }),
        slot({ id: 'c', labelEn: 'Uttara morning', warehouseId: 'h2' }),
        slot({ id: 'a', labelEn: 'Morning' }),
      ],
      [hub(), UTTARA],
    );

    const under = (name: string) =>
      within(screen.getByRole('region', { name }))
        .getAllByRole('listitem')
        .map((item) => item.textContent);
    expect(under('Gulshan Hub')).toEqual([
      expect.stringContaining('9 am to 11 amMorning'),
      expect.stringContaining('6 pm to 8 pmEvening'),
    ]);
    expect(under('Uttara Hub')).toEqual([expect.stringContaining('Uttara morning')]);
  });

  it('offers a new slot for each open hub', () => {
    list([], [hub(), UTTARA]);
    expect(screen.getByRole('link', { name: 'Add a slot for Uttara Hub' })).toHaveAttribute(
      'href',
      '/admin/delivery/slots/new?hub=h2',
    );
    expect(screen.getByRole('link', { name: 'Add a slot' })).toHaveAttribute(
      'href',
      '/admin/delivery/slots/new',
    );
  });

  it.each([
    ['has none', []],
    ['has only slots that are off', [slot({ isActive: false })]],
  ])('says what customers can do when a hub %s', (_case, slots) => {
    list(slots);
    expect(screen.getByText(NONE_ON)).toBeInTheDocument();
  });

  it('shows a closed hub last, only while it has slots, and offers it no new one', () => {
    const { unmount } = list([slot({ warehouseId: 'h3' })], [CLOSED, hub()]);
    expect(hubs()).toEqual(['Gulshan Hub', 'Old Hub']);
    expect(screen.getByText('Hub closed')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add a slot for Old Hub' })).not.toBeInTheDocument();
    unmount();

    list([], [CLOSED, hub()]);
    expect(hubs()).toEqual(['Gulshan Hub']);
  });

  it('says when there is no hub to deliver from', () => {
    list([], []);
    expect(
      screen.getByText('No hubs yet. Warehouse staff add the first one under Stock.'),
    ).toBeInTheDocument();
  });

  it.each([
    ['slots', { ok: false as const, status: 503 }, { ok: true as const, data: [hub()] }],
    ['hubs', { ok: true as const, data: [] }, { ok: false as const, status: 503 }],
  ])('says when the %s could not be loaded', (_which, slots, loadedHubs) => {
    renderWithIntl(<SlotsView slots={slots} hubs={loadedHubs} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The delivery slots could not be loaded just now.',
    );
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin/delivery/slots',
    );
  });

  it('marks its tab', () => {
    list([]);
    const tabs = within(screen.getByRole('navigation', { name: 'Delivery pages' }));
    expect(tabs.getByRole('link', { name: 'Slots' })).toHaveAttribute('aria-current', 'page');
    expect(tabs.getByRole('link', { name: 'Zones' })).toHaveAttribute('href', '/admin/delivery');
  });
});

describe('slot form', () => {
  const options = () =>
    within(screen.getByLabelText('Hub'))
      .getAllByRole('option')
      .map((option) => option.textContent);

  it('starts an edit from what is saved and sends all of it', async () => {
    vi.mocked(actions.updateSlotAction).mockResolvedValue(DONE);
    const saved = slot({
      labelBn: 'রাত',
      startMinute: 1200,
      endMinute: 1440,
      daysOfWeek: [5, 6],
      supportsPerishable: true,
    });
    await show(<SlotView slot={saved} hubs={[hub(), UTTARA]} />);

    await press('Save slot');

    expect(sentTo(actions.updateSlotAction)).toEqual({
      id: 's1',
      nameEn: 'Morning',
      nameBn: 'রাত',
      hub: 'h1',
      start: '20:00',
      end: '00:00',
      day: ['5', '6'],
      capacity: '20',
      cutoff: '60',
      cold: 'on',
    });
    expect(screen.getByText('Slot saved.')).toBeInTheDocument();
  });

  it('starts a new slot empty but for every day, at the only open hub', async () => {
    vi.mocked(actions.createSlotAction).mockResolvedValue(refused('Enter a name.'));
    await show(<NewSlotView hubs={[hub(), CLOSED]} />);

    expect(options()).toEqual(['Choose the hub', 'Gulshan Hub']);
    expect(screen.queryByRole('button', { name: 'Switch off' })).not.toBeInTheDocument();
    await press('Add slot');

    expect(sentTo(actions.createSlotAction)).toEqual({
      nameEn: '',
      nameBn: '',
      hub: 'h1',
      start: '',
      end: '',
      day: ['0', '1', '2', '3', '4', '5', '6'],
      capacity: '',
      cutoff: '0',
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name.');
  });

  it.each([
    [undefined, ''],
    ['h2', 'h2'],
    ['h3', ''],
  ])('with several hubs open and %s asked for, chooses %j', async (hubId, chosen) => {
    await show(<NewSlotView hubs={[hub(), UTTARA, CLOSED]} hubId={hubId} />);
    expect(screen.getByLabelText('Hub')).toHaveValue(chosen);
  });

  it('keeps the closed hub of an old slot among the choices', async () => {
    await show(<SlotView slot={slot({ warehouseId: 'h3' })} hubs={[hub(), CLOSED]} />);
    expect(options()).toEqual(['Choose the hub', 'Gulshan Hub', 'Old Hub (closed)']);
    expect(screen.getByLabelText('Hub')).toHaveValue('h3');
  });

  it('has no form when no hub is open', async () => {
    await show(<NewSlotView hubs={[CLOSED]} />);
    expect(
      screen.getByText(
        'No hub is open, so there is nowhere to deliver from. Warehouse staff open hubs under Stock.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add slot' })).not.toBeInTheDocument();
  });

  describe('with open orders', () => {
    it('shows what they were promised, and sends only the rest', async () => {
      vi.mocked(actions.updateSlotAction).mockResolvedValue(DONE);
      const busy = slot({ openOrders: 2, supportsPerishable: true, daysOfWeek: [5, 6] });
      await show(<SlotView slot={busy} hubs={[hub(), UTTARA]} />);

      const promise = screen.getByRole('region', { name: 'Promised to customers' });
      expect(promise).toHaveTextContent(
        '2 orders in this slot are still to be delivered, so this cannot change until they are.',
      );
      expect(promise).toHaveTextContent('Time9 am to 11 am');
      expect(promise).toHaveTextContent('DaysFri, Sat');
      expect(promise).toHaveTextContent('HubGulshan Hub');
      expect(promise).toHaveTextContent('Cold transportYes');
      for (const label of ['Hub', 'Starts', 'Ends', 'Friday']) {
        expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
      }
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

      await press('Save slot');
      expect(sentTo(actions.updateSlotAction)).toEqual({
        id: 's1',
        promised: 'true',
        nameEn: 'Morning',
        nameBn: '',
        capacity: '20',
        cutoff: '60',
        day: [],
      });
    });

    it('lets cold transport be added', async () => {
      await show(<SlotView slot={slot({ openOrders: 1 })} hubs={[hub()]} />);

      expect(screen.getByRole('region', { name: 'Promised to customers' })).toHaveTextContent(
        '1 order in this slot is still to be delivered, so this cannot change until it is.',
      );
      expect(
        screen.getByRole('checkbox', { name: 'The van keeps chilled and frozen items cold' }),
      ).not.toBeChecked();
    });

    it('can still be switched off', async () => {
      vi.mocked(actions.switchSlotAction).mockResolvedValue(DONE);
      const view = await show(<SlotView slot={slot({ openOrders: 1 })} hubs={[hub()]} />);

      await press('Switch off');
      expect(screen.getByRole('group', { name: 'Switch Morning off?' })).toHaveFocus();
      expect(actions.switchSlotAction).not.toHaveBeenCalled();
      await press('Yes, switch it off');
      expect(sentTo(actions.switchSlotAction)).toMatchObject({ id: 's1', on: 'false' });
      expect(await screen.findByText('Morning is off.')).toBeInTheDocument();

      view.rerender(<SlotView slot={slot({ openOrders: 1, isActive: false })} hubs={[hub()]} />);
      vi.mocked(actions.switchSlotAction).mockClear();
      await press('Switch on');
      expect(sentTo(actions.switchSlotAction)).toMatchObject({ id: 's1', on: 'true' });
      expect(await screen.findByText('Morning is on again.')).toBeInTheDocument();
    });
  });
});
