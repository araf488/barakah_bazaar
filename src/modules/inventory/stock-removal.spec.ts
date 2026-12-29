import { refuseRemoval, removalRefused } from './stock-removal';

const LEVELS = { onHand: 20, reserved: 5, expired: 0 };

describe('refuseRemoval', () => {
  it.each([15, 1, 0, -500])('allows %i of 20 with 5 reserved', (units) => {
    expect(refuseRemoval(LEVELS, units)).toBeNull();
  });

  it.each([16, 21])('refuses %i of 20 with 5 reserved', (units) => {
    expect(refuseRemoval(LEVELS, units)).toEqual({ kind: 'not-enough', onHand: 20, reserved: 5 });
  });

  it('refuses where there is no line, adding included', () => {
    expect(refuseRemoval(undefined, 1)).toEqual({ kind: 'no-line' });
    expect(refuseRemoval(undefined, -1)).toEqual({ kind: 'no-line' });
  });
});

describe('removalRefused', () => {
  it('blames the shelf when there are too few units', () => {
    expect(removalRefused({ kind: 'not-enough', onHand: 20, reserved: 5 }, 21)).toEqual({
      ok: false,
      status: 409,
      message: 'Only 20 units are on hand. An adjustment cannot take stock below zero.',
    });
  });

  it('blames the reservations when the units are there', () => {
    expect(removalRefused({ kind: 'not-enough', onHand: 20, reserved: 5 }, 20)).toEqual({
      ok: false,
      status: 409,
      message:
        '5 of the 20 units on hand are reserved for open orders and cannot be removed until those are sent or cancelled.',
    });
  });

  it('answers 404 where there is no line', () => {
    expect(removalRefused({ kind: 'no-line' }, 1)).toEqual({
      ok: false,
      status: 404,
      message: 'No stock has ever been received for this variant at this warehouse.',
    });
  });
});
