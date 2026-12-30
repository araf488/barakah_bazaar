import { deviceNameOf } from '../../../lib/account/device';
import { formatDeviceMoment } from '../../../lib/account/format';
import type { DeviceSession, DeviceSessions } from '../../../lib/account/security';
import { endDeviceAction, endEveryDeviceAction } from '../../../lib/admin/account/actions';
import { DEVICES_COPY } from '../../../lib/admin/account/copy';
import { fill } from '../../../lib/admin/plural';
import { ADMIN_ROUTES } from '../../../lib/admin/routes';
import { DeviceIcon } from '../../account/DeviceIcon';
import { ConfirmButton } from '../ConfirmAction';
import { NoticeArea } from '../stock/NoticeArea';
import { LoadFailed, Pill } from '../stock/parts';

const LOCALE = 'en';

const when = (iso: string): string => formatDeviceMoment(iso, LOCALE);

/** "Chrome on Android", or as much of it as the browser said. */
const labelOf = ({ browser, system }: ReturnType<typeof deviceNameOf>): string =>
  browser && system
    ? fill(DEVICES_COPY.deviceOn, { browser, system })
    : (browser ?? system ?? DEVICES_COPY.unknown);

function Device({ session }: { session: DeviceSession }) {
  const name = deviceNameOf(session.userAgent);
  const device = labelOf(name);
  const signedIn = fill(DEVICES_COPY.signedIn, { when: when(session.createdAt) });
  const network = session.ipAddress
    ? fill(DEVICES_COPY.network, { address: session.ipAddress })
    : null;
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex min-w-0 gap-3">
        <DeviceIcon system={name.system} />
        <div className="min-w-0 space-y-1 text-sm text-subtle">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
            <span className="break-words">{device}</span>
            {session.current ? <Pill tone="good">{DEVICES_COPY.thisDevice}</Pill> : null}
          </p>
          {session.lastUsedAt ? (
            <p>{fill(DEVICES_COPY.lastActive, { when: when(session.lastUsedAt) })}</p>
          ) : null}
          <p className="break-words">{[signedIn, network].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      {session.current ? null : (
        <ConfirmButton
          button={DEVICES_COPY.signOut}
          buttonLabel={fill(DEVICES_COPY.signOutNamed, { device })}
          pending={DEVICES_COPY.signingOut}
          done={fill(DEVICES_COPY.signedOut, { device })}
          action={endDeviceAction}
          fields={{ id: session.id }}
        />
      )}
    </li>
  );
}

/** Where a staff member is signed in, this device first, and the way out of each and of all. */
export function StaffDevices({ devices }: { devices: DeviceSessions }) {
  if (!devices.ok) {
    return <LoadFailed message={DEVICES_COPY.loadError} retryHref={ADMIN_ROUTES.accountSecurity} />;
  }
  const { button, pending, hint, confirm } = DEVICES_COPY.everywhere;
  const isOnlyThisOne = devices.sessions.every((session) => session.current);
  return (
    <section
      aria-labelledby="devices-heading"
      className="space-y-5 rounded-2xl border border-border bg-white p-5"
    >
      <div className="space-y-1">
        <h2 id="devices-heading" className="font-display text-xl font-semibold text-ink">
          {DEVICES_COPY.heading}
        </h2>
        <p className="text-sm text-subtle">{DEVICES_COPY.intro}</p>
      </div>
      <NoticeArea>
        <ul className="divide-y divide-border">
          {devices.sessions.map((session) => (
            <Device key={session.id} session={session} />
          ))}
        </ul>
        {isOnlyThisOne ? <p className="text-sm text-subtle">{DEVICES_COPY.only}</p> : null}
        <div className="space-y-2 border-t border-border pt-5">
          {/* The page has gone to sign-in by the time there is anything to say. */}
          <ConfirmButton
            button={button}
            pending={pending}
            confirm={confirm}
            done=""
            action={endEveryDeviceAction}
            fields={{}}
          />
          <p className="text-xs text-subtle">{hint}</p>
        </div>
      </NoticeArea>
    </section>
  );
}
