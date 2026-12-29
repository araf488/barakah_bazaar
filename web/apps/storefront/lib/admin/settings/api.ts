import { cache } from 'react';

import { type CallerContext, callApiExplained } from '../../auth/api';
import { readAsStaff } from '../read';

// The sign-in settings routes (src/modules/admin/auth-settings-admin.controller.ts). Super admins
// only.

export interface AuthSettings {
  accessTokenMinutes: number;
  customerRefreshIdleMinutes: number;
  customerRefreshAbsoluteMinutes: number;
  staffRefreshIdleMinutes: number;
  staffRefreshAbsoluteMinutes: number;
  staffMfaRequired: boolean;
  emailVerificationGraceHours: number;
  refreshReuseGraceSeconds: number;
}

export interface AuthSettingsView {
  settings: AuthSettings;
  /** Those whose saved value could not be used: the default is in force instead. */
  fallbacks: (keyof AuthSettings)[];
  /** Null while nobody has saved any. */
  updatedAt: string | null;
}

export type AuthSettingsChange = Partial<AuthSettings> & {
  /** The settings this change was made from; the API refuses it when they have changed since. */
  expectedUpdatedAt: string | null;
  confirmDisableStaffMfa?: true;
};

const PATH = '/admin/auth-settings';

export const getAuthSettings = cache(() => readAsStaff<AuthSettingsView>(PATH));

export const authSettingsApi = {
  update: (caller: CallerContext, change: AuthSettingsChange) =>
    callApiExplained<unknown>('PATCH', PATH, caller, change),
};
