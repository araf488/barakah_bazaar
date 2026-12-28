import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const refresh = vi.fn();
const router = { refresh };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const { AutoRefresh } = await import('../AutoRefresh');

const MINUTE = 60_000;
const fetchMock = vi.fn();

const setHidden = (hidden: boolean) => {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
  document.dispatchEvent(new Event('visibilitychange'));
};
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetchMock);
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'hidden');
});

describe('AutoRefresh', () => {
  it('draws the page again every minute, asking first whether the portal can', async () => {
    render(<AutoRefresh />);

    await wait(MINUTE - 1);
    expect(refresh).not.toHaveBeenCalled();
    await wait(1);
    expect(fetchMock).toHaveBeenCalledWith('/admin/ready', { cache: 'no-store' });
    expect(refresh).toHaveBeenCalledTimes(1);
    await wait(MINUTE);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('does nothing while the tab is hidden', async () => {
    render(<AutoRefresh />);
    setHidden(true);

    await wait(10 * MINUTE);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('catches up at once when a tab hidden for over a minute is opened', async () => {
    render(<AutoRefresh />);
    setHidden(true);
    await wait(5 * MINUTE);

    setHidden(false);
    await wait(0);
    expect(refresh).toHaveBeenCalledTimes(1);

    await wait(MINUTE);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('does not hurry when the tab was hidden only briefly', async () => {
    render(<AutoRefresh />);
    setHidden(true);
    await wait(5_000);
    setHidden(false);
    await wait(0);

    expect(refresh).not.toHaveBeenCalled();
  });

  it('leaves the page alone while the portal cannot answer, then picks up again', async () => {
    render(<AutoRefresh />);

    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await wait(MINUTE);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await wait(MINUTE);
    expect(refresh).not.toHaveBeenCalled();

    await wait(MINUTE);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('stops when the page is left, even with an answer still on its way', async () => {
    let answer: (response: Response) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => (answer = resolve)));
    const { unmount } = render(<AutoRefresh />);
    await wait(MINUTE);

    unmount();
    answer(new Response(null, { status: 204 }));
    await wait(3 * MINUTE);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });
});
