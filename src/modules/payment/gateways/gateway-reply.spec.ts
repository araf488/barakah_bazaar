import {
  chargeFailure,
  errorNameOf,
  fill,
  isRecord,
  readJsonObject,
  refundFailure,
  textOf,
} from './gateway-reply';

describe('gateway reply helpers', () => {
  it.each([
    [{ a: 1 }, true],
    [{}, true],
    [null, false],
    [['a'], false],
    ['text', false],
    [undefined, false],
  ])('says whether %j is a JSON object: %s', (value, expected) => {
    expect(isRecord(value)).toBe(expected);
  });

  it.each([
    ['VALID', 'VALID'],
    [' kept as sent ', ' kept as sent '],
    ['', null],
    ['   ', null],
    [12, null],
    [null, null],
    [{ nested: true }, null],
  ])('reads the field %j as %j', (value, expected) => {
    expect(textOf({ field: value }, 'field')).toBe(expected);
  });

  it('reads a missing field as null', () => {
    expect(textOf({}, 'field')).toBeNull();
  });

  it('fills a template without reading `$` in the value as a pattern', () => {
    expect(fill('Answered: {0}.', "$& and $'")).toBe("Answered: $& and $'.");
  });

  it.each([
    ['{"status":"VALID"}', { status: 'VALID' }],
    ['["VALID"]', null],
    ['"VALID"', null],
    ['<html>Bad gateway</html>', null],
    ['', null],
  ])('reads the body %j as %j', async (text, expected) => {
    await expect(readJsonObject(new Response(text))).resolves.toEqual(expected);
  });

  it('names an error without its message, which can hold a URL', () => {
    expect(errorNameOf(new TypeError('https://host/?store_passwd=secret'))).toBe('TypeError');
    expect(errorNameOf({ name: 'TimeoutError', message: 'secret' })).toBe('TimeoutError');
    expect(errorNameOf('https://host/?store_passwd=secret')).toBe('string');
    expect(errorNameOf(null)).toBe('object');
  });

  it('builds a refused charge and a refused refund', () => {
    expect(chargeFailure('No.')).toEqual({
      ok: false,
      reference: null,
      pending: false,
      failureReason: 'No.',
    });
    expect(refundFailure('No.', true)).toEqual({
      ok: false,
      reference: null,
      pending: false,
      failureReason: 'No.',
      ambiguous: true,
    });
  });
});
