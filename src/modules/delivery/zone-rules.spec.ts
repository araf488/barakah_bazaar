import { refuseLosingDefault, refuseMalformedRules, RuleSpec } from './zone-rules';

const NEEDED =
  'This is the default zone, and there must always be one. Make another zone the default instead.';
const MUST_BE_ON =
  'The default zone must be switched on: it sets the fee for every address no other zone covers.';

const zone = (isDefault: boolean, isActive: boolean) => ({ isDefault, isActive });
const place = (division: string, district: string | null = null, unit: string | null = null) =>
  ({ division, district, unit }) satisfies RuleSpec;

describe('refuseLosingDefault', () => {
  it.each([
    ['the default zone stays as it is', zone(true, true), zone(true, true)],
    ['an ordinary zone is switched off', zone(false, true), zone(false, false)],
    ['an ordinary zone that is on becomes the default', zone(false, true), zone(true, true)],
    ['a zone is switched on and made the default at once', zone(false, false), zone(true, true)],
    ['a default zone that was off is switched on', zone(true, false), zone(true, true)],
  ])('allows it when %s', (_case, current, next) => {
    expect(refuseLosingDefault(current, next)).toBeNull();
  });

  it.each([
    ['unmarking the default', zone(true, true), zone(false, true), NEEDED],
    ['unmarking and switching it off at once', zone(true, true), zone(false, false), NEEDED],
    ['switching the default off', zone(true, true), zone(true, false), MUST_BE_ON],
    ['making a zone that is off the default', zone(false, false), zone(true, false), MUST_BE_ON],
    ['editing a default that is already off', zone(true, false), zone(true, false), MUST_BE_ON],
  ])('refuses %s', (_case, current, next, message) => {
    expect(refuseLosingDefault(current, next)).toEqual({ ok: false, status: 409, message });
  });
});

describe('refuseMalformedRules', () => {
  it('allows a division, a district in it and a unit in that: they are three different places', () => {
    const rules = [
      place('Dhaka'),
      place('Dhaka', 'Dhaka'),
      place('Dhaka', 'Dhaka', 'Gulshan'),
      place('Khulna'),
    ];

    expect(refuseMalformedRules(rules)).toBeNull();
  });

  it('allows a zone with no places, which is what a default zone usually is', () => {
    expect(refuseMalformedRules([])).toBeNull();
  });

  it('refuses a unit without its district', () => {
    expect(refuseMalformedRules([place('Dhaka', null, 'Gulshan')])).toEqual({
      ok: false,
      status: 400,
      message: 'A rule naming a unit must also name its district.',
    });
  });

  it.each([
    ['a division', place('Dhaka')],
    ['a district', place('Dhaka', 'Gazipur')],
    ['a unit', place('Dhaka', 'Dhaka', 'Gulshan')],
  ])('refuses %s named twice', (_case, twice) => {
    expect(refuseMalformedRules([twice, place('Khulna'), { ...twice }])).toEqual({
      ok: false,
      status: 400,
      message: 'The same place is named twice. Name each place once.',
    });
  });
});
