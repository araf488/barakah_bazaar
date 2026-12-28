import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ActivityQueryDto } from './team.dto';

const ID = '7d3f3f0e-6f0a-4c53-9f0e-0c9a4b6f3a11';

const invalidFields = async (query: object): Promise<string[]> =>
  (await validate(plainToInstance(ActivityQueryDto, query))).map(({ property }) => property);

describe('ActivityQueryDto', () => {
  it('asks for thirty rows of everything when nothing is given', async () => {
    const query = plainToInstance(ActivityQueryDto, {});

    await expect(validate(query)).resolves.toEqual([]);
    expect(query).toEqual({ limit: 30 });
  });

  it('accepts every filter at once', async () => {
    const query = { cursor: 'abc', limit: '50', actorId: ID, kind: 'sign-in' };

    await expect(invalidFields(query)).resolves.toEqual([]);
    expect(plainToInstance(ActivityQueryDto, query).limit).toBe(50);
  });

  it.each([
    ['limit', { limit: '0' }],
    ['limit', { limit: '51' }],
    ['limit', { limit: '1.5' }],
    ['limit', { limit: 'many' }],
    ['actorId', { actorId: 'rahim' }],
    ['kind', { kind: 'everything' }],
    ['cursor', { cursor: 'a'.repeat(201) }],
    ['cursor', { cursor: ['a', 'b'] }],
  ])('refuses a wrong %s: %j', async (field, query) => {
    await expect(invalidFields(query)).resolves.toEqual([field]);
  });
});
