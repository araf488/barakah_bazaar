import { SetAside } from './set-aside';

describe('SetAside', () => {
  const COOLDOWN = 1_000;
  const idOf = (id: string): string => id;
  const ids = (count: number): string[] => Array.from({ length: count }, (_, index) => `r${index}`);

  it('asks for a full batch, and hands back at most that many', async () => {
    const read = jest.fn().mockResolvedValue(ids(60));

    await expect(new SetAside(COOLDOWN).batch(0, read, idOf)).resolves.toEqual(ids(50));
    expect(read).toHaveBeenCalledWith(50);
  });

  it('leaves out what was set aside, and asks for as many more', async () => {
    const setAside = new SetAside(COOLDOWN);
    setAside.add('r0', 0);
    const read = jest.fn().mockResolvedValue(['r0', 'r1']);

    await expect(setAside.batch(COOLDOWN - 1, read, idOf)).resolves.toEqual(['r1']);
    expect(read).toHaveBeenCalledWith(51);
  });

  it('takes a row back once its time has passed', async () => {
    const setAside = new SetAside(COOLDOWN);
    setAside.add('r0', 0);
    const read = jest.fn().mockResolvedValue(['r0']);

    await expect(setAside.batch(COOLDOWN, read, idOf)).resolves.toEqual(['r0']);
    expect(read).toHaveBeenCalledWith(50);
  });

  it('passes on that the rows could not be read', async () => {
    await expect(
      new SetAside(COOLDOWN).batch(0, () => Promise.resolve(null), idOf),
    ).resolves.toBeNull();
  });
});
