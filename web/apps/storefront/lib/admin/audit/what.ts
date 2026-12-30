import { ACTIVITY_LABELS } from '../dashboard/copy';
import { fill } from '../plural';

// What the audit log can be narrowed to: one kind of record, or one thing done to it. Mirrors the
// API's lists (`AdminAuditActions` and `InventoryAuditActions`), by the record they are kept under.

interface Acts {
  /** Stands where the name of what was changed goes in the sentence. */
  noun: string;
  actions: readonly string[];
}

interface Group {
  entity: string;
  heading: string;
  all: string;
  acts: readonly Acts[];
}

const actionsOf = (prefix: string, ...names: string[]): string[] =>
  names.map((name) => `${prefix}.${name}`);

const GROUPS: readonly Group[] = [
  {
    entity: 'Product',
    heading: 'Products',
    all: 'All product changes',
    acts: [
      {
        noun: 'a product',
        actions: actionsOf(
          'product',
          'created',
          'imported',
          'updated',
          'published',
          'unpublished',
          'deactivated',
        ),
      },
    ],
  },
  {
    entity: 'ProductVariant',
    heading: 'Packs',
    all: 'All pack changes',
    acts: [
      // The sentence says "the pack" itself.
      { noun: '', actions: actionsOf('variant', 'created', 'updated', 'deactivated') },
      { noun: 'a pack', actions: actionsOf('stock', 'low_level_changed', 'cost_changed') },
    ],
  },
  {
    entity: 'ProductImage',
    heading: 'Product photos',
    all: 'All photo changes',
    acts: [
      { noun: 'a product', actions: actionsOf('product_image', 'added', 'updated', 'removed') },
    ],
  },
  {
    entity: 'Category',
    heading: 'Categories',
    all: 'All category changes',
    acts: [
      { noun: 'a category', actions: actionsOf('category', 'created', 'updated', 'deactivated') },
    ],
  },
  {
    entity: 'Warehouse',
    heading: 'Hubs',
    all: 'All hub changes',
    acts: [
      {
        noun: 'a hub',
        actions: actionsOf('warehouse', 'created', 'updated', 'deactivated', 'reactivated'),
      },
    ],
  },
  {
    entity: 'Promotion',
    heading: 'Promo codes',
    all: 'All promo code changes',
    acts: [{ noun: 'a promo code', actions: actionsOf('promotion', 'created', 'updated') }],
  },
  {
    entity: 'Review',
    heading: 'Reviews',
    all: 'All review decisions',
    acts: [{ noun: 'a review', actions: actionsOf('review', 'published', 'rejected') }],
  },
  {
    entity: 'PaymentTransaction',
    heading: 'Payments',
    all: 'All payments',
    acts: [
      {
        noun: 'an order',
        actions: actionsOf(
          'payment',
          'cash_collected',
          'approved',
          'refunded',
          'refund_claim_resolved',
        ),
      },
    ],
  },
  {
    entity: 'DeliveryZone',
    heading: 'Delivery zones',
    all: 'All zone changes',
    acts: [{ noun: 'a delivery zone', actions: actionsOf('delivery_zone', 'created', 'updated') }],
  },
  {
    entity: 'DeliverySlot',
    heading: 'Delivery slots',
    all: 'All slot changes',
    acts: [{ noun: 'a delivery slot', actions: actionsOf('delivery_slot', 'created', 'updated') }],
  },
  {
    entity: 'User',
    heading: 'Accounts',
    all: 'All account changes',
    acts: [
      {
        noun: 'a customer',
        actions: actionsOf('customer', 'created_by_staff', 'disabled', 'enabled'),
      },
      {
        noun: 'a staff member',
        actions: actionsOf(
          'staff',
          'role_changed',
          'disabled',
          'enabled',
          'signed_out',
          'two_step_reset',
          'profile_updated',
        ),
      },
    ],
  },
  {
    entity: 'StaffInvitation',
    heading: 'Staff invitations',
    all: 'All invitations',
    acts: [
      {
        noun: 'someone',
        actions: actionsOf(
          'staff',
          'invited',
          'invitation_resent',
          'invitation_revoked',
          'invitation_accepted',
        ),
      },
    ],
  },
  {
    entity: 'Session',
    heading: 'Staff sign-ins',
    all: 'All sign-in activity',
    acts: [
      {
        noun: '',
        actions: actionsOf(
          'auth',
          'login',
          'new_device',
          'login_failed',
          'mfa_failed',
          'logout',
          'session_revoked',
          'password_changed',
        ),
      },
    ],
  },
  {
    entity: 'AuthSettings',
    heading: 'Sign-in settings',
    all: 'All sign-in settings changes',
    acts: [
      {
        noun: '',
        actions: actionsOf('auth', 'settings_updated', 'staff_mfa_disabled', 'staff_mfa_enabled'),
      },
    ],
  },
];

const capitalised = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

const labelOf = (action: string, noun: string): string =>
  capitalised(fill(ACTIVITY_LABELS[action] ?? action, { target: noun }).trim());

/** The choices, by the kind of record they are about: everything on it first, then each action. */
export const WHAT_GROUPS = GROUPS.map(({ entity, heading, all, acts }) => ({
  label: heading,
  options: [
    { value: entity, label: all },
    ...acts.flatMap(({ noun, actions }) =>
      actions.map((action) => ({ value: action, label: labelOf(action, noun) })),
    ),
  ],
}));

const CHOICES = new Set(WHAT_GROUPS.flatMap(({ options }) => options.map(({ value }) => value)));

export const isWhat = (value: string): boolean => CHOICES.has(value);

/** An action has a dot in it ("product.updated"); a kind of record has none ("Product"). */
export const isAction = (what: string): boolean => what.includes('.');
