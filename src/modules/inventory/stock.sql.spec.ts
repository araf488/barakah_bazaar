import { isLowStock, isOnSale, joinExpiredUnits, matchesSearch } from './stock.sql';

const NOW = new Date('2026-12-28T02:30:00.000Z');

// What these fragments select is proved against Postgres in test/inventory-stock.e2e-spec.ts.
describe('stock SQL fragments', () => {
  it('sends every value as a parameter', () => {
    expect(joinExpiredUnits(NOW).values).toEqual([NOW]);
    expect(isOnSale(NOW).values).toEqual([NOW]);
  });

  it('counts five or fewer as low where a hub has set no level', () => {
    expect(isLowStock().values).toEqual([5]);
  });

  describe('matchesSearch', () => {
    it('looks for every word', () => {
      const { sql, values } = matchesSearch('  almond   500g ');

      expect(values).toEqual(['%almond%', '%500g%']);
      expect(sql).toContain(' AND ');
    });

    it('finds wildcards as the characters they are', () => {
      expect(matchesSearch(String.raw`50% a_b c\d`).values).toEqual([
        String.raw`%50\%%`,
        String.raw`%a\_b%`,
        String.raw`%c\\d%`,
      ]);
    });

    it.each(['', '   '])('matches everything for %j', (search) => {
      expect(matchesSearch(search).sql).toBe('TRUE');
    });
  });
});
