'use client';

import { Check, Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

/** How long the button says what happened. */
const STATUS_FOR_MS = 2500;

type Status = 'copy' | 'copied' | 'failed';

/** Copies one promo code. The code itself stays selectable for a browser that refuses. */
export function CopyCodeButton({ code }: { code: string }) {
  const t = useTranslations('offers');
  const [status, setStatus] = useState<Status>('copy');

  useEffect(() => {
    if (status === 'copy') {
      return undefined;
    }
    const timer = setTimeout(() => setStatus('copy'), STATUS_FOR_MS);
    return () => clearTimeout(timer);
  }, [status]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  };

  return (
    <button
      type="button"
      onClick={() => void copy()}
      className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-brand bg-white px-3 text-sm font-semibold whitespace-nowrap text-brand transition hover:bg-brand hover:text-white active:scale-95"
    >
      {status === 'copied' ? (
        <Check aria-hidden="true" size={16} />
      ) : (
        <Copy aria-hidden="true" size={16} />
      )}
      {/* One flex item, so the space before the hidden words survives. */}
      <span>
        <span aria-live="polite">{t(status)}</span>{' '}
        <span className="sr-only">{t('copyLabel', { code })}</span>
      </span>
    </button>
  );
}
