import Link from 'next/link';

import { momentText } from '../../../lib/admin/audit/values';
import { auditHref, SETTINGS_WHAT } from '../../../lib/admin/audit/query';
import type { Loaded } from '../../../lib/admin/orders/api';
import { fill } from '../../../lib/admin/plural';
import {
  makeTwoStepOptionalAction,
  requireTwoStepAction,
} from '../../../lib/admin/settings/actions';
import type { AuthSettingsView } from '../../../lib/admin/settings/api';
import { SETTING_LABELS, SETTINGS_COPY, TWO_STEP_COPY } from '../../../lib/admin/settings/copy';
import { SETTINGS_PATH } from '../../../lib/admin/settings/query';
import { ArrivalNotice } from '../AccountParts';
import { ConfirmAction } from '../ConfirmAction';
import { NoticeArea } from '../stock/NoticeArea';
import { LoadFailed, Pill } from '../stock/parts';
import { LifetimesForm } from './LifetimesForm';

function TwoStep({ isRequired, updatedAt }: { isRequired: boolean; updatedAt: string | null }) {
  const { heading, intro, state, on, off, turnOn, turnOff } = TWO_STEP_COPY;
  return (
    <NoticeArea>
      <ConfirmAction
        heading={heading}
        intro={intro}
        {...(isRequired ? turnOff : turnOn)}
        action={isRequired ? makeTwoStepOptionalAction : requireTwoStepAction}
        fields={{ updatedAt: updatedAt ?? '' }}
      >
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink">
          {state}
          <Pill tone={isRequired ? 'good' : 'quiet'}>{isRequired ? on : off}</Pill>
        </p>
      </ConfirmAction>
    </NoticeArea>
  );
}

function Settings({ settings, fallbacks, updatedAt }: AuthSettingsView) {
  return (
    <>
      {fallbacks.length > 0 ? (
        <ArrivalNotice tone="warning">
          {fill(SETTINGS_COPY.fallbacks, {
            fields: fallbacks.map((field) => SETTING_LABELS[field]).join(', '),
          })}
        </ArrivalNotice>
      ) : null}
      <TwoStep isRequired={settings.staffMfaRequired} updatedAt={updatedAt} />
      <LifetimesForm settings={settings} updatedAt={updatedAt} />
      <p className="flex flex-wrap items-center gap-x-3 text-sm text-subtle">
        {updatedAt
          ? fill(SETTINGS_COPY.changed, { date: momentText(updatedAt) })
          : SETTINGS_COPY.neverChanged}
        <Link
          href={auditHref({ page: 1, what: SETTINGS_WHAT })}
          className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4"
        >
          {SETTINGS_COPY.history}
        </Link>
      </p>
    </>
  );
}

/** How everyone signs in and for how long, for super admins. */
export function SettingsView({ result }: { result: Loaded<AuthSettingsView> }) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-semibold text-ink">{SETTINGS_COPY.title}</h1>
        <p className="text-sm text-subtle">{SETTINGS_COPY.intro}</p>
      </div>
      {result.ok ? (
        <Settings {...result.data} />
      ) : (
        <LoadFailed message={SETTINGS_COPY.loadError} retryHref={SETTINGS_PATH} />
      )}
    </div>
  );
}
