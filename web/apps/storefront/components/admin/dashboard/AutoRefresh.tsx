'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { REFRESH_INTERVAL_MS } from '../../../lib/admin/dashboard/rules';
import { ADMIN_ROUTES } from '../../../lib/admin/routes';

const canRefresh = async (): Promise<boolean> => {
  try {
    const answer = await fetch(ADMIN_ROUTES.ready, { cache: 'no-store' });
    return answer.ok;
  } catch {
    return false;
  }
};

/**
 * Draws the page again every minute while someone can see it, and at once when a tab hidden for
 * longer than that is opened again. It asks first whether the portal can answer: when it cannot,
 * the numbers on screen stay, with the time they are from, and the next minute tries again.
 */
export function AutoRefresh() {
  const router = useRouter();

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let stopped = false;
    let lastTry = Date.now();

    const refresh = async () => {
      lastTry = Date.now();
      const ready = await canRefresh();
      if (ready && !stopped && !document.hidden) {
        router.refresh();
      }
    };
    const pause = () => {
      clearInterval(timer);
      timer = undefined;
    };
    const resume = () => {
      pause();
      if (Date.now() - lastTry >= REFRESH_INTERVAL_MS) {
        void refresh();
      }
      timer = setInterval(() => void refresh(), REFRESH_INTERVAL_MS);
    };
    const onVisibilityChange = () => (document.hidden ? pause() : resume());

    onVisibilityChange();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stopped = true;
      pause();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [router]);

  return null;
}
