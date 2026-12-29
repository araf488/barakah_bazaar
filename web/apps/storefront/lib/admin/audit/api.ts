import { cache } from 'react';

import { listStaffCategories } from '../catalog/api';
import { USERS_PATH } from '../customers/api';
import type { Loaded } from '../orders/api';
import { readAsStaff } from '../read';
import type { AccountRole } from '../roles';
import type { StaffMember } from '../staff/api';
import { nameOf } from '../staff/copy';
import { listHubs, type Paged } from '../stock/api';
import { auditApiQuery, type AuditQuery } from './query';

// The audit log route (src/modules/admin/admin.controller.ts), for super admins.

/** One side of a change, as it was written down: a whole record, or only what mattered. */
export type Snapshot = Readonly<Record<string, unknown>> | null;

export interface AuditEntry {
  id: string;
  actorId: string;
  /** Their name now, or their email when they have none. */
  actorName: string;
  /** Their email and role when they did it. */
  actorEmail: string | null;
  actorRole: AccountRole;
  action: string;
  entityType: string;
  entityId: string;
  /** What a reader would open: a pack's product, a payment's order. */
  targetType: string;
  targetId: string | null;
  targetLabel: string | null;
  before: Snapshot;
  after: Snapshot;
  requestId: string | null;
  createdAt: string;
}

export interface Person {
  id: string;
  name: string;
}

/** What the log's ids stand for. Whatever could not be loaded is missing, and its id is shown. */
export interface AuditNames {
  people: readonly Person[];
  /** The name of each hub, category and staff member, by id. */
  byId: Readonly<Record<string, string>>;
}

/** The most the API gives in one page. */
const PEOPLE_LIMIT = 100;

export const listAudit = cache((query: AuditQuery) =>
  readAsStaff<Paged<AuditEntry>>(`/admin/audit-log?${auditApiQuery(query)}`),
);

const itemsOf = <T>(result: Loaded<readonly T[]>): readonly T[] => (result.ok ? result.data : []);

export const getAuditNames = cache(async (): Promise<AuditNames> => {
  const [staff, hubs, categories] = await Promise.all([
    readAsStaff<Paged<StaffMember>>(`${USERS_PATH}?group=staff&limit=${PEOPLE_LIMIT}`),
    listHubs(),
    listStaffCategories(),
  ]);
  const people = (staff.ok ? staff.data.items : []).map((member) => ({
    id: member.id,
    name: nameOf(member),
  }));
  const named = [...itemsOf(hubs), ...itemsOf(categories)].map(({ id, nameEn }) => [id, nameEn]);
  return {
    people,
    byId: Object.fromEntries([...named, ...people.map(({ id, name }) => [id, name])]),
  };
});
