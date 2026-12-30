'use client';

import { useActionState, useId, useState } from 'react';

import { resolveClaimAction } from '../../../lib/admin/payments/actions';
import type { ClaimOutcome } from '../../../lib/admin/payments/api';
import { fillCopy, LEDGER_COPY } from '../../../lib/admin/payments/copy';
import { REFUND_TRX_ID_MAX_LENGTH } from '../../../lib/admin/payments/rules';
import { IDLE } from '../../../lib/admin/staffCall';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { StaffNotice } from '../StaffNotice';

/**
 * Settles one stuck online refund after the staff member looked it up in the provider's merchant
 * portal: refunded (with the provider's refund id when there is one) or not (the next sweep retries).
 */
export function ResolveClaimForm({ claimId, provider }: { claimId: string; provider: string }) {
  const [state, action, pending] = useActionState(resolveClaimAction, IDLE);
  const [outcome, setOutcome] = useState<ClaimOutcome | null>(null);
  const [trxId, setTrxId] = useState('');
  const id = useId();

  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-3"
    >
      <input type="hidden" name="claimId" value={claimId} />
      <fieldset className="space-y-1">
        <legend className="mb-1 text-sm font-semibold text-ink">
          {fillCopy(LEDGER_COPY.outcome, { provider })}
        </legend>
        {(['refunded', 'not-refunded'] as const).map((value) => (
          <label key={value} className="flex min-h-11 items-center gap-3 text-sm text-ink">
            <input
              type="radio"
              name="outcome"
              value={value}
              checked={outcome === value}
              onChange={() => setOutcome(value)}
              className="size-5 shrink-0 accent-brand"
            />
            {fillCopy(
              value === 'refunded' ? LEDGER_COPY.resolveRefunded : LEDGER_COPY.resolveNotRefunded,
              { provider },
            )}
          </label>
        ))}
      </fieldset>
      {outcome === 'refunded' ? (
        <div>
          <label htmlFor={`${id}-trx`} className="mb-1.5 block text-sm font-semibold text-ink">
            {LEDGER_COPY.resolveTrxId}
          </label>
          <input
            id={`${id}-trx`}
            name="refundTransactionId"
            value={trxId}
            onChange={(event) => setTrxId(event.target.value)}
            maxLength={REFUND_TRX_ID_MAX_LENGTH}
            autoComplete="off"
            spellCheck={false}
            className="min-h-11 w-full rounded-xl border border-border bg-white px-4 font-mono text-base text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
          />
        </div>
      ) : null}
      <button
        type="submit"
        disabled={pending || outcome === null}
        className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light disabled:opacity-50"
      >
        {pending ? LEDGER_COPY.resolvePending : LEDGER_COPY.resolveSubmit}
      </button>
      <StaffNotice state={state} done={LEDGER_COPY.resolveDone} />
    </form>
  );
}
