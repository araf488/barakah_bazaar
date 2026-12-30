import { AdminAuditAction, AdminAuditActions } from '../../admin/admin.constants';
import { InventoryAuditActions } from '../../inventory/inventory.constants';
import { DashboardRange } from '../dashboard.constants';

/** The table an activity row comes from. Part of its place in the feed, and so of the cursor. */
export const ActivitySources = ['audit', 'order', 'stock'] as const;
export type ActivitySource = (typeof ActivitySources)[number];

/** What the feed can be narrowed to. `staff` also covers customer accounts, delivery and settings. */
export const ActivityKinds = [
  'orders',
  'payments',
  'catalog',
  'promotions',
  'reviews',
  'stock',
  'staff',
  'sign-in',
] as const;
export type ActivityKind = (typeof ActivityKinds)[number];

type AuditAction =
  AdminAuditAction | (typeof InventoryAuditActions)[keyof typeof InventoryAuditActions];

/**
 * The kind of every audited action. Exhaustive on purpose: a new action does not compile until it
 * is given a kind, so none can be missing from every filter.
 */
export const ActivityKindByAction: Readonly<Record<AuditAction, ActivityKind>> = {
  [AdminAuditActions.CategoryCreated]: 'catalog',
  [AdminAuditActions.CategoryUpdated]: 'catalog',
  [AdminAuditActions.CategoryDeactivated]: 'catalog',
  [AdminAuditActions.ProductCreated]: 'catalog',
  [AdminAuditActions.ProductsImported]: 'catalog',
  [AdminAuditActions.ProductUpdated]: 'catalog',
  [AdminAuditActions.ProductPublished]: 'catalog',
  [AdminAuditActions.ProductUnpublished]: 'catalog',
  [AdminAuditActions.ProductDeactivated]: 'catalog',
  [AdminAuditActions.VariantCreated]: 'catalog',
  [AdminAuditActions.VariantUpdated]: 'catalog',
  [AdminAuditActions.VariantDeactivated]: 'catalog',
  [AdminAuditActions.ImageAdded]: 'catalog',
  [AdminAuditActions.ImageUpdated]: 'catalog',
  [AdminAuditActions.ImageRemoved]: 'catalog',
  [AdminAuditActions.CustomerDisabled]: 'staff',
  [AdminAuditActions.CustomerEnabled]: 'staff',
  [AdminAuditActions.CustomerCreatedByStaff]: 'staff',
  [AdminAuditActions.StaffRoleChanged]: 'staff',
  [AdminAuditActions.StaffDisabled]: 'staff',
  [AdminAuditActions.StaffEnabled]: 'staff',
  [AdminAuditActions.StaffSignedOut]: 'staff',
  [AdminAuditActions.StaffTwoStepReset]: 'staff',
  [AdminAuditActions.StaffProfileUpdated]: 'staff',
  [AdminAuditActions.StaffInvited]: 'staff',
  [AdminAuditActions.StaffInvitationResent]: 'staff',
  [AdminAuditActions.StaffInvitationRevoked]: 'staff',
  [AdminAuditActions.StaffInvitationAccepted]: 'staff',
  [AdminAuditActions.ZoneCreated]: 'staff',
  [AdminAuditActions.ZoneUpdated]: 'staff',
  [AdminAuditActions.SlotCreated]: 'staff',
  [AdminAuditActions.SlotUpdated]: 'staff',
  [AdminAuditActions.PromotionCreated]: 'promotions',
  [AdminAuditActions.PromotionUpdated]: 'promotions',
  [AdminAuditActions.PaymentRefundClaimResolved]: 'payments',
  [AdminAuditActions.PaymentCashCollected]: 'payments',
  [AdminAuditActions.PaymentRefunded]: 'payments',
  [AdminAuditActions.PaymentApproved]: 'payments',
  [AdminAuditActions.ReviewPublished]: 'reviews',
  [AdminAuditActions.ReviewRejected]: 'reviews',
  [AdminAuditActions.AuthLogin]: 'sign-in',
  [AdminAuditActions.AuthLoginFailed]: 'sign-in',
  [AdminAuditActions.AuthMfaFailed]: 'sign-in',
  [AdminAuditActions.AuthLogout]: 'sign-in',
  [AdminAuditActions.AuthSessionRevoked]: 'sign-in',
  [AdminAuditActions.AuthPasswordChanged]: 'sign-in',
  [AdminAuditActions.AuthNewDevice]: 'sign-in',
  [AdminAuditActions.AuthSettingsUpdated]: 'staff',
  [AdminAuditActions.AuthStaffMfaDisabled]: 'staff',
  [AdminAuditActions.AuthStaffMfaEnabled]: 'staff',
  [InventoryAuditActions.WarehouseCreated]: 'stock',
  [InventoryAuditActions.WarehouseUpdated]: 'stock',
  [InventoryAuditActions.WarehouseDeactivated]: 'stock',
  [InventoryAuditActions.WarehouseReactivated]: 'stock',
  [InventoryAuditActions.StockReceived]: 'stock',
  [InventoryAuditActions.StockAdjusted]: 'stock',
  [InventoryAuditActions.LowLevelChanged]: 'stock',
  [InventoryAuditActions.BatchCostChanged]: 'stock',
};

export const TeamConstants = {
  /**
   * A session used within this many minutes is "active now". A session in constant use is stamped
   * at most every `AuthConstants.SessionTouchIntervalMinutes`, so this must stay well above it.
   */
  ActiveWithinMinutes: 10,
  FeedLimit: 30,
  MaxFeedLimit: 50,
  /** Longer than any cursor this API hands out. */
  MaxCursorLength: 200,
} as const;

/** What the security counts cover, whatever range is asked for. */
export const SecurityRange: DashboardRange = '7d';

export const TeamMessages = {
  /** `cursor` was not one this API handed out. */
  UnknownCursor: 'That place in the activity list does not exist. Start again from the newest.',
} as const;
