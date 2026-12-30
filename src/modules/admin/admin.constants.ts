import { UserRole } from '../../infra/prisma/prisma-client';
import { InventoryAuditActions, InventoryConstants } from '../inventory/inventory.constants';

/** Admin-module constants. Cross-cutting values live in app.constants.ts. */
/** DI tokens for the ports this module resolves at runtime. */
export const AdminTokens = {
  /** Where staff invitations are sent. Bound to the noop sender by default. */
  EmailSender: 'ADMIN_EMAIL_SENDER',
} as const;

export const AdminConstants = {
  /** Route segment this module is mounted on, under the global API prefix. */
  RouteBase: 'admin',
  /** Resource label used in not-found messages. */
  AuditEntryResourceName: 'Audit entry',
  /** Audit reads are heavy; cap a page lower than the app-wide maximum. */
  MaxAuditPageSize: 50,
  UserResourceName: 'User',
  /** Resource label used in invitation not-found messages. */
  InvitationResourceName: 'Invitation',
  /**
   * How long an invitation is good for.
   *
   * A week: long enough to survive a holiday, short enough that a forwarded or leaked email
   * stops being a working permission grant reasonably soon.
   */
  InvitationValidDays: 7,
  /** Bytes of entropy in the emailed token, before base64url encoding. */
  InvitationTokenBytes: 32,
  MaxInvitationPageSize: 50,
  /** The roles an invitation may grant. A customer signs up, and is never invited. */
  InvitableRoles: Object.values(UserRole).filter((role) => role !== UserRole.CUSTOMER),
  /** Bytes of entropy in the never-disclosed placeholder password of a staff-created customer. */
  PlaceholderPasswordBytes: 32,
  /** Longest email address accepted when staff create a customer (RFC 5321 limit). */
  EmailMaxLength: 320,
  /** Longest invitation token accepted on the accept endpoint. */
  InvitationTokenMaxLength: 128,
  /**
   * Admin portal path the emailed invitation link points at; the token is appended as a query.
   * The portal is served by the storefront app under /admin (staff cookies are scoped there).
   */
  InvitationAcceptPath: '/admin/accept-invitation',
  /** Subject line of the staff invitation email. */
  InvitationEmailSubject: 'You have been invited to the Barakah Bazaar backoffice',
  /**
   * Body of the staff invitation email: role, link, validity in days.
   *
   * The raw token appears only inside the link ({1}), which makes this template the one place
   * a raw token is allowed to appear. It must never be logged.
   */
  InvitationEmailTemplate:
    'You have been invited to join the Barakah Bazaar backoffice as {0}.\n\n' +
    'Open this link to choose your password and create your account:\n\n  {1}\n\n' +
    'The invitation is valid for {2} days. If you were not expecting this, ignore it.',
  MaxUserSearchLength: 120,
  /** How many of a customer's orders staff see beside the account. */
  RecentOrdersShown: 10,
  ImageResourceName: 'Product image',
  MaxImagesPerProduct: 10,
  MaxAltTextLength: 200,
  /** Formats a storefront can render everywhere. HEIC and TIFF cannot be. */
  AllowedImageTypes: ['image/jpeg', 'image/png', 'image/webp'] as readonly string[],
  CategoryResourceName: 'Category',
  ProductResourceName: 'Product',
  /** Longest text the staff product search accepts. */
  MaxCatalogSearchLength: 80,
  VariantResourceName: 'Product variant',
  MaxNameLength: 200,
  MaxSlugLength: 140,
  MaxDescriptionLength: 5000,
  MaxSkuLength: 64,
  MaxUnitLabelLength: 40,
  MaxBrandLength: 120,
  /** Rows one import may carry. Bounded so the whole import fits in one transaction. */
  MaxImportRows: 500,
  MaxImportBytes: 1_000_000,
  /** Lowercase letters, digits and single hyphens. The storefront routes on this. */
  SlugPattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
} as const;

/** The two kinds of account the user list can be narrowed to. */
export const AccountGroups = { Customer: 'customer', Staff: 'staff' } as const;

export type AccountGroup = (typeof AccountGroups)[keyof typeof AccountGroups];

/**
 * Every auditable action, as a dotted `entity.verb`.
 *
 * A closed set rather than free-text strings: the audit log is queried by action, and a
 * typo'd verb makes a write invisible to the search that would have found it.
 */
export const AdminAuditActions = {
  CategoryCreated: 'category.created',
  CategoryUpdated: 'category.updated',
  CategoryDeactivated: 'category.deactivated',
  ProductCreated: 'product.created',
  ProductsImported: 'product.imported',
  ProductUpdated: 'product.updated',
  ProductPublished: 'product.published',
  ProductUnpublished: 'product.unpublished',
  ProductDeactivated: 'product.deactivated',
  VariantCreated: 'variant.created',
  VariantUpdated: 'variant.updated',
  VariantDeactivated: 'variant.deactivated',
  ImageAdded: 'product_image.added',
  ImageUpdated: 'product_image.updated',
  ImageRemoved: 'product_image.removed',
  CustomerDisabled: 'customer.disabled',
  CustomerEnabled: 'customer.enabled',
  /** Support opened a customer account on the customer's behalf. */
  CustomerCreatedByStaff: 'customer.created_by_staff',
  StaffRoleChanged: 'staff.role_changed',
  StaffDisabled: 'staff.disabled',
  StaffEnabled: 'staff.enabled',
  /** A super admin ended every session of another staff member. */
  StaffSignedOut: 'staff.signed_out',
  /** A super admin cleared another staff member's second factor. */
  StaffTwoStepReset: 'staff.two_step_reset',
  StaffInvited: 'staff.invited',
  StaffInvitationResent: 'staff.invitation_resent',
  StaffInvitationRevoked: 'staff.invitation_revoked',
  StaffInvitationAccepted: 'staff.invitation_accepted',
  ZoneCreated: 'delivery_zone.created',
  ZoneUpdated: 'delivery_zone.updated',
  PromotionCreated: 'promotion.created',
  PromotionUpdated: 'promotion.updated',
  SlotCreated: 'delivery_slot.created',
  SlotUpdated: 'delivery_slot.updated',
  /**
   * A SUPER_ADMIN settled an online refund left PENDING, after checking the provider's merchant
   * portal: `after.outcome` says whether the provider had refunded it (ruling R18).
   */
  PaymentRefundClaimResolved: 'payment.refund_claim_resolved',
  /** Staff recorded cash a customer handed over. */
  PaymentCashCollected: 'payment.cash_collected',
  /**
   * Staff sent money back. The only record of who did, for an online refund: its ledger row names no person.
   * The automatic refunds the sweeper makes have no staff actor and are not audited.
   */
  PaymentRefunded: 'payment.refunded',
  /** Staff let an order go ahead whose payment the provider had warned about. */
  PaymentApproved: 'payment.approved',
  ReviewPublished: 'review.published',
  ReviewRejected: 'review.rejected',

  // Authentication events, written by AuthEventsService. Staff only — see the class comment
  // there for why a customer login is deliberately not recorded.
  AuthLogin: 'auth.login',
  AuthLoginFailed: 'auth.login_failed',
  AuthMfaFailed: 'auth.mfa_failed',
  AuthLogout: 'auth.logout',
  AuthSessionRevoked: 'auth.session_revoked',
  // Not a credential: this is the audit action written when someone changes their password,
  // and the literal is the queryable name of that event.

  AuthPasswordChanged: 'auth.password_changed',
  AuthNewDevice: 'auth.new_device',
  /** The auth settings row was changed through `PATCH /admin/auth-settings`. */
  AuthSettingsUpdated: 'auth.settings_updated',
  /**
   * The same write when it turned `staffMfaRequired` from true to false. Its own action, so the
   * one settings change that weakens staff sign-in can be found without reading every diff.
   */
  AuthStaffMfaDisabled: 'auth.staff_mfa_disabled',
  /**
   * The same write when it turned `staffMfaRequired` from false to true. It also revokes every
   * live staff session in the same transaction, and `after.revokedStaffSessions` records how
   * many — a mass sign-out that must be findable without reading every diff.
   */
  AuthStaffMfaEnabled: 'auth.staff_mfa_enabled',
} as const;

export type AdminAuditAction = (typeof AdminAuditActions)[keyof typeof AdminAuditActions];

/** Entity labels used in `entityType`. Kept together so no service invents its own. */
export const AdminAuditEntities = {
  Category: 'Category',
  Product: 'Product',
  ProductVariant: 'ProductVariant',
  ProductImage: 'ProductImage',
  User: 'User',
  StaffInvitation: 'StaffInvitation',
  DeliveryZone: 'DeliveryZone',
  Promotion: 'Promotion',
  DeliverySlot: 'DeliverySlot',
  Session: 'Session',
  AuthSettings: 'AuthSettings',
  PaymentTransaction: 'PaymentTransaction',
  Review: 'Review',
} as const;

/** Every action a trail entry can carry. The stock module names its own, in the same trail. */
export const AuditTrailActions: readonly string[] = [
  ...Object.values(AdminAuditActions),
  ...Object.values(InventoryAuditActions),
];

/** Every entity a trail entry can be about, the stock module's included. */
export const AuditTrailEntities: readonly string[] = [
  ...Object.values(AdminAuditEntities),
  InventoryConstants.WarehouseResourceName,
];

export const AdminMessages = {
  /** A PATCH whose body carried no field that the endpoint can change. */
  NothingToChange: 'Nothing to change.',
  /** An auth settings write lost an optimistic-concurrency race to another write. */
  SettingsChangedConcurrently:
    'The auth settings changed while you were editing. Reload them and try again.',
  /** An invitation was sent to an address that already has an account. */
  InviteeAlreadyExists:
    'That email already has an account. Change its role instead of inviting it.',
  /** A second invitation while one is still open for the same address. */
  InvitationAlreadyOpen:
    'That email already has an open invitation. Send it a new link, or withdraw it before inviting again.',
  /** An accept was attempted for an address that already has an account. */
  InvitationAccountExists:
    'An account already exists for this email address. Sign in, and ask an administrator to change your role.',
  /** The token did not match any invitation, or matched one no longer usable. */
  InvitationInvalid: 'This invitation link is not valid. Ask for a new one.',
  /** The invitation was valid but its deadline has passed. */
  InvitationExpired: 'This invitation has expired. Ask for a new one.',
  /** Acting on an invitation that is already accepted or revoked. */
  InvitationNotPending: 'This invitation is no longer open.',
  /** Support tried to create a customer for an address that already has an account. */
  CustomerAlreadyExists: 'An account already exists for that email address.',
  /** Refusing an action a staff member aimed at their own account. */
  CannotActOnSelf:
    'You cannot change your own account here. Ask another super admin to make this change.',
  /** SUPPORT tried to enable or disable someone who is not a customer. */
  StaffAccountNeedsSuperAdmin: 'Only a super admin can change a staff account.',
  /** SUPPORT asked to see someone who is not a customer. */
  StaffAccountHidden: 'Only a super admin can see staff accounts.',
  /** A sign-out or two-step reset aimed at a customer. */
  NotStaffAccount: 'This is a customer account, not a staff account.',
  /** A two-step reset for someone who never turned it on. */
  TwoStepNotSetUp: 'This person has not set up two-step sign-in.',
  /** Refusing to remove the last super admin. */
  LastSuperAdmin:
    'This is the only super admin. Promote someone else before changing this account.',
  /** {0} = the cap. */
  ImageLimitReachedTemplate:
    'A product may have at most {0} images. Remove one before adding another.',
  /** A URL that did not come from our own storage bucket. */
  ImageUrlNotOurs:
    "Image URLs must point at this project's product-images storage bucket. Request an upload URL first.",
  /** {0} = the type sent, {1} = the allowed list. */
  ImageTypeUnsupportedTemplate: '{0} is not a supported image type. Use one of: {1}.',
  /** Storage is not configured, so no upload URL can be minted. */
  StorageUnavailable: 'Image uploads are not available right now.',
  /** The file had no usable rows. */
  ImportEmpty: 'The file contains no product rows.',
  /** {0} = the row cap. */
  ImportTooLargeTemplate:
    'An import may contain at most {0} rows. Split the file and upload it in parts.',
  /** Nothing was written because at least one row was rejected. */
  ImportRejected:
    'Nothing was imported. Every row must be valid — fix the rows listed below and upload again.',
  /** {0} = the slug already taken. */
  SlugTakenTemplate: 'The slug "{0}" is already in use. Slugs must be unique.',
  /** {0} = the SKU already taken. */
  SkuTakenTemplate: 'The SKU "{0}" is already in use.',
  /** A parent category that does not exist, or is itself inactive. */
  ParentCategoryUnavailable: 'The parent category does not exist or is inactive.',
  /** A category cannot be its own ancestor. */
  CategoryCycle: 'A category cannot be moved beneath itself or one of its own descendants.',
  /** Refusing to deactivate a category that still holds live products. */
  CategoryInUse:
    'This category still has active products or subcategories. Move or deactivate them first.',
  /** The product's category must exist and be active. */
  CategoryUnavailable: 'The selected category does not exist or is inactive.',
  /** Publishing needs something to sell. */
  PublishNeedsVariant:
    'A product needs at least one active variant with a price before it can be published.',
  /** WEIGHT pricing is meaningless without a net weight. */
  WeightRequired:
    'This product is priced by weight, so every variant must specify its weight in grams.',
  /** compareAtPrice is the "was" price and must be higher than what is charged. */
  CompareAtPriceTooLow: 'The compare-at price must be higher than the selling price.',
  /** Returned when an audit write fails during an operation that requires one. */
  AuditTrailUnavailable:
    'The change could not be recorded in the audit trail and was not applied. Please try again.',
} as const;
