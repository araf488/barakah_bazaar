import type { Loaded } from '../../../lib/admin/orders/api';
import { fill } from '../../../lib/admin/plural';
import { ROLE_LABELS } from '../../../lib/admin/roles';
import type { Invitation, InvitationListQuery } from '../../../lib/admin/staff/api';
import { INVITATION_FILTER_LABELS, INVITATIONS_COPY } from '../../../lib/admin/staff/copy';
import { invitationsHref } from '../../../lib/admin/staff/query';
import { INVITATION_FILTERS } from '../../../lib/admin/staff/rules';
import type { Paged } from '../../../lib/admin/stock/api';
import { formatOrderDate } from '../../../lib/orders/format';
import { FilterChips } from '../FilterChips';
import { Pagination } from '../Pagination';
import { NoticeArea } from '../stock/NoticeArea';
import { EmptyList, LoadFailed, Pill } from '../stock/parts';
import { InvitationActions } from './InvitationActions';
import { InvitationLinks } from './InvitationLinks';
import { InviteForm } from './InviteForm';
import { StaffTabs } from './StaffTabs';

const LIST_HEADING_ID = 'sent-invitations';

const on = (template: string, date: string): string =>
  fill(template, { date: formatOrderDate(date, 'en') });

interface Standing {
  label: string;
  tone: 'good' | 'bad' | 'quiet';
  /** The date that goes with it. */
  when: string;
}

/** How an invitation stands now, which its status alone does not say once the deadline passes. */
const standingOf = (invitation: Invitation): Standing => {
  const { status, acceptedAt, revokedAt, expiresAt } = invitation;
  if (status === 'ACCEPTED') {
    return {
      label: INVITATIONS_COPY.accepted,
      tone: 'good',
      when: on(INVITATIONS_COPY.acceptedOn, acceptedAt ?? expiresAt),
    };
  }
  if (status === 'REVOKED') {
    return {
      label: INVITATIONS_COPY.withdrawn,
      tone: 'quiet',
      when: on(INVITATIONS_COPY.withdrawnOn, revokedAt ?? expiresAt),
    };
  }
  return invitation.isExpired
    ? {
        label: INVITATIONS_COPY.expired,
        tone: 'bad',
        when: on(INVITATIONS_COPY.expiredOn, expiresAt),
      }
    : {
        label: INVITATIONS_COPY.waiting,
        tone: 'quiet',
        when: on(INVITATIONS_COPY.expiresOn, expiresAt),
      };
};

const sentBy = ({ invitedByName, createdAt }: Invitation): string =>
  invitedByName === null
    ? on(INVITATIONS_COPY.sentAtSetUp, createdAt)
    : on(fill(INVITATIONS_COPY.sentBy, { name: invitedByName }), createdAt);

function InvitationRow({ invitation }: { invitation: Invitation }) {
  const { id, email, role, status } = invitation;
  const { label, tone, when } = standingOf(invitation);
  return (
    <li className="space-y-3 rounded-xl border border-border bg-white px-4 py-3">
      <div className="space-y-0.5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span dir="ltr" className="min-w-0 text-sm font-semibold break-all text-ink">
            {email}
          </span>
          <Pill tone={tone}>{label}</Pill>
        </p>
        <p className="text-sm text-ink">{ROLE_LABELS[role]}</p>
        <p className="text-xs break-words text-subtle">{sentBy(invitation)}</p>
        <p className="text-xs text-subtle">{when}</p>
      </div>
      {status === 'PENDING' ? <InvitationActions id={id} email={email} /> : null}
    </li>
  );
}

function Results({
  query,
  result,
}: {
  query: InvitationListQuery;
  result: Loaded<Paged<Invitation>>;
}) {
  if (!result.ok) {
    return <LoadFailed message={INVITATIONS_COPY.loadError} retryHref={invitationsHref(query)} />;
  }
  const { items, meta } = result.data;
  if (items.length === 0) {
    return (
      <EmptyList
        message={query.filter ? INVITATIONS_COPY.empty : INVITATIONS_COPY.emptyAll}
        firstPageHref={meta.totalItems > 0 ? invitationsHref({ ...query, page: 1 }) : undefined}
      />
    );
  }
  return (
    <div className="space-y-4">
      <ul className="space-y-1.5">
        {items.map((invitation) => (
          <InvitationRow key={invitation.id} invitation={invitation} />
        ))}
      </ul>
      <Pagination
        page={query.page}
        meta={meta}
        hrefOf={(page) => invitationsHref({ ...query, page })}
      />
    </div>
  );
}

/** Inviting someone to be staff, and what became of everyone invited so far. */
export function InvitationsView({
  query,
  result,
}: {
  query: InvitationListQuery;
  result: Loaded<Paged<Invitation>>;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-semibold text-ink">{INVITATIONS_COPY.title}</h1>
      <StaffTabs current="invitations" />
      <NoticeArea>
        <InvitationLinks>
          <InviteForm />
          <section aria-labelledby={LIST_HEADING_ID} className="space-y-4">
            <h2 id={LIST_HEADING_ID} className="font-display text-xl font-semibold text-ink">
              {INVITATIONS_COPY.listHeading}
            </h2>
            <FilterChips
              label={INVITATIONS_COPY.filter}
              chips={[undefined, ...INVITATION_FILTERS].map((filter) => ({
                label: filter ? INVITATION_FILTER_LABELS[filter] : INVITATIONS_COPY.all,
                href: invitationsHref({ page: 1, filter }),
                current: query.filter === filter,
              }))}
            />
            <Results query={query} result={result} />
          </section>
        </InvitationLinks>
      </NoticeArea>
    </div>
  );
}
