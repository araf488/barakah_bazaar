'use client';

import { Check, Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

/** How long the button says the link was copied. */
const COPIED_FOR_MS = 2500;

const ABORTED = 'AbortError';

const isCancelled = (error: unknown): boolean =>
  error instanceof DOMException && error.name === ABORTED;

type Status = 'idle' | 'copied' | 'failed';

/** Opens the device's share sheet; where there is none, copies the product's address. */
export function ShareButton({ title, url }: { title: string; url: string }) {
  const t = useTranslations('pdp.share');
  const [status, setStatus] = useState<Status>('idle');

  useEffect(() => {
    if (status === 'idle') {
      return undefined;
    }
    const timer = setTimeout(() => setStatus('idle'), COPIED_FOR_MS);
    return () => clearTimeout(timer);
  }, [status]);

  const share = async () => {
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setStatus('copied');
    } catch (error) {
      setStatus(isCancelled(error) ? 'idle' : 'failed');
    }
  };

  return (
    <button
      type="button"
      onClick={() => void share()}
      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full border border-border bg-white px-3 sm:px-4 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand active:scale-95"
    >
      {status === 'copied' ? (
        <Check aria-hidden="true" size={16} />
      ) : (
        <Share2 aria-hidden="true" size={16} />
      )}
      <span aria-live="polite" className={status === 'idle' ? 'max-sm:sr-only' : undefined}>
        {t(status)}
      </span>
    </button>
  );
}
