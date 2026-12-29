import { OPEN_ORDER, refuseBrokenPromise, refuseIncoherentSlot, SlotPromise } from './slot-rules';

const promise = (overrides: Partial<SlotPromise> = {}): SlotPromise => ({
  warehouseId: 'hub-1',
  startMinute: 540,
  endMinute: 660,
  daysOfWeek: [0, 1, 2],
  supportsPerishable: true,
  ...overrides,
});

describe('OPEN_ORDER', () => {
  it('leaves out only the orders nobody is waiting for any more', () => {
    expect(OPEN_ORDER).toEqual({ status: { notIn: ['DELIVERED', 'CANCELLED', 'REFUNDED'] } });
  });
});

describe('refuseIncoherentSlot', () => {
  it.each([
    ['an ordinary window', { startMinute: 540, endMinute: 660, cutoffMinutes: 120 }],
    ['a one-minute window', { startMinute: 540, endMinute: 541, cutoffMinutes: 0 }],
    ['a cutoff as long as the lead time', { startMinute: 540, endMinute: 660, cutoffMinutes: 540 }],
  ])('allows %s', (_case, slot) => {
    expect(refuseIncoherentSlot(slot)).toBeNull();
  });

  it.each([
    ['ends before it starts', 660, 540],
    ['ends as it starts', 540, 540],
  ])('refuses a window that %s', (_case, startMinute, endMinute) => {
    expect(refuseIncoherentSlot({ startMinute, endMinute, cutoffMinutes: 0 })).toEqual({
      ok: false,
      status: 400,
      message: 'A delivery window must end after it starts.',
    });
  });

  it('refuses a cutoff one minute longer than the lead time', () => {
    expect(refuseIncoherentSlot({ startMinute: 540, endMinute: 660, cutoffMinutes: 541 })).toEqual({
      ok: false,
      status: 400,
      message:
        'The cutoff is longer than the time before the window opens, so it could never be booked.',
    });
  });
});

describe('refuseBrokenPromise', () => {
  const changes: [string, Partial<SlotPromise>][] = [
    ['the hub', { warehouseId: 'hub-2' }],
    ['the start', { startMinute: 600 }],
    ['the end', { endMinute: 720 }],
    ['a day taken away', { daysOfWeek: [0, 1] }],
    ['a day added', { daysOfWeek: [0, 1, 2, 3] }],
    ['a day swapped', { daysOfWeek: [0, 1, 3] }],
    ['cold transport taken away', { supportsPerishable: false }],
  ];

  it.each(changes)('refuses %s while an order waits for it', (_case, change) => {
    expect(refuseBrokenPromise(promise(), promise(change), 1)).toEqual({
      ok: false,
      status: 409,
      message:
        'Orders still to deliver in this slot: 1. Its time, days, hub and cold transport cannot change until they are done. Switch it off and add another slot instead.',
    });
  });

  it.each(changes)('allows %s when no order waits for it', (_case, change) => {
    expect(refuseBrokenPromise(promise(), promise(change), 0)).toBeNull();
  });

  it('allows an edit that sends the same promise back, the days in another order', () => {
    expect(refuseBrokenPromise(promise(), promise({ daysOfWeek: [2, 0, 1] }), 3)).toBeNull();
  });

  it('allows cold transport to be added: nobody was promised less', () => {
    const current = promise({ supportsPerishable: false });

    expect(refuseBrokenPromise(current, promise({ supportsPerishable: true }), 3)).toBeNull();
  });
});
