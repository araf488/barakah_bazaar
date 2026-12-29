'use client';

import { startTransition, useActionState, useId, useState } from 'react';

import { fill } from '../../../lib/admin/plural';
import { IDLE, type StaffActionState } from '../../../lib/admin/staffCall';
import type { Hub } from '../../../lib/admin/stock/api';
import { setHubOpenAction } from '../../../lib/admin/stock/hubActions';
import { HUB_STATUS_COPY } from '../../../lib/admin/stock/hubCopy';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { DANGER_BUTTON, QUIET_BUTTON } from '../fields';
import { StaffNotice } from '../StaffNotice';
import { NoticeArea, useAnnounce } from './NoticeArea';

type HubToSwitch = Pick<Hub, 'id' | 'nameEn' | 'isActive'>;

const HEADING = 'font-display text-xl font-semibold text-ink';

/** Moves the focus to the question, which takes the place of the button that asked it. */
const focusOnShow = (element: HTMLElement | null) => element?.focus();

/** The action, saying above the section that it is done: its buttons change with the hub. */
const useSetOpen = (hub: HubToSwitch) => {
  const announce = useAnnounce();
  return useActionState(async (prev: StaffActionState, form: FormData) => {
    const state = await setHubOpenAction(prev, form);
    if (state.status === 'done') {
      const said = hub.isActive ? HUB_STATUS_COPY.closed : HUB_STATUS_COPY.reopened;
      // After an await this is outside the action's transition. Back inside, the message shows
      // together with the refreshed hub.
      startTransition(() => announce(fill(said, { name: hub.nameEn })));
    }
    return state;
  }, IDLE);
};

/** Closing asks once more: orders move to other hubs at once. */
function CloseHub({ hub }: { hub: HubToSwitch }) {
  const [state, action, pending] = useSetOpen(hub);
  const [confirming, setConfirming] = useState(false);
  const questionId = useId();
  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      className="space-y-4"
    >
      <input type="hidden" name="hubId" value={hub.id} />
      <input type="hidden" name="open" value="false" />
      <div className="space-y-1">
        <h2 className={HEADING}>{HUB_STATUS_COPY.closeHeading}</h2>
        <p className="text-sm text-subtle">{HUB_STATUS_COPY.closeIntro}</p>
      </div>
      {confirming ? (
        <div
          ref={focusOnShow}
          role="group"
          tabIndex={-1}
          aria-labelledby={questionId}
          className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4"
        >
          <p id={questionId} className="text-sm font-semibold break-words text-red-900">
            {fill(HUB_STATUS_COPY.confirmTitle, { name: hub.nameEn })}
          </p>
          <p className="text-sm text-red-900">{HUB_STATUS_COPY.confirm}</p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={pending} className={DANGER_BUTTON}>
              {pending ? HUB_STATUS_COPY.closing : HUB_STATUS_COPY.confirmClose}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(false)}
              className={QUIET_BUTTON}
            >
              {HUB_STATUS_COPY.keep}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className={DANGER_BUTTON}>
          {HUB_STATUS_COPY.close}
        </button>
      )}
      {state.status === 'error' ? <StaffNotice state={state} done="" /> : null}
    </form>
  );
}

function ReopenHub({ hub }: { hub: HubToSwitch }) {
  const [state, action, pending] = useSetOpen(hub);
  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      className="space-y-4"
    >
      <input type="hidden" name="hubId" value={hub.id} />
      <input type="hidden" name="open" value="true" />
      <div className="space-y-1">
        <h2 className={HEADING}>{HUB_STATUS_COPY.reopenHeading}</h2>
        <p className="text-sm text-subtle">{HUB_STATUS_COPY.reopenIntro}</p>
      </div>
      <button type="submit" disabled={pending} className={QUIET_BUTTON}>
        {pending ? HUB_STATUS_COPY.reopening : HUB_STATUS_COPY.reopen}
      </button>
      {state.status === 'error' ? <StaffNotice state={state} done="" /> : null}
    </form>
  );
}

/** Takes a hub out of service, or puts it back. */
export function HubStatus({ hub }: { hub: HubToSwitch }) {
  return (
    <div className="space-y-4">
      <NoticeArea>
        <section className="rounded-2xl border border-border bg-white p-5">
          {hub.isActive ? <CloseHub hub={hub} /> : <ReopenHub hub={hub} />}
        </section>
      </NoticeArea>
    </div>
  );
}
