import { cache } from 'react';

import { type DeviceSessions, readDeviceSessions } from '../../account/security';
import { type AuthUser, type CallerContext, callApiExplained } from '../../auth/api';
import { staffCaller } from '../session';

// A staff member's own account: the profile route (src/modules/admin/staff-profile.controller.ts)
// and the devices they are signed in on, which the API keeps the same way for everyone.

export interface StaffProfileInput {
  fullName: string;
  /** Null: none. */
  phone: string | null;
}

export const staffProfileApi = {
  update: (caller: CallerContext, input: StaffProfileInput) =>
    callApiExplained<AuthUser>('PUT', '/admin/me', caller, input),
};

export const getStaffDevices = cache(async (): Promise<DeviceSessions> =>
  readDeviceSessions(await staffCaller()),
);
