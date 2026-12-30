import en from '../../../messages/en.json';

// The words of a staff member's own pages, and of the menu that opens them. English only, like
// the rest of the portal. What the shop's customers read about their password and their devices
// is said the same way here.

const { password, devices } = en.security;

export const ACCOUNT_MENU_COPY = {
  /** Around the name shown beside the icon on wide screens. */
  open: 'Account menu, {name}',
  label: 'Your account',
  profile: 'Your profile',
  security: 'Password and devices',
  shop: 'View the shop',
  signOut: 'Sign out',
} as const;

export const ACCOUNT_COPY = {
  title: 'Your account',
  tabs: 'Your account pages',
  profile: 'Profile',
  security: 'Password and devices',
} as const;

export const PROFILE_COPY = {
  heading: 'Your details',
  intro: 'Colleagues see your name beside what you do in this portal.',
  fullName: 'Full name',
  phone: 'Phone number',
  phoneHint: 'Where colleagues can reach you, such as 01712345678. Leave it empty for none.',
  save: 'Save',
  saving: 'Saving…',
  saved: 'Your details are saved.',
  fixedHeading: 'Sign-in and role',
  email: 'Email',
  emailHint: 'You sign in with this address, so it cannot be changed here.',
  role: 'Role',
  roleHint: 'Only a super admin can change it.',
  joined: 'Account made',
} as const;

export const PROFILE_ERRORS = {
  name: 'Enter your name, up to 120 characters.',
  phone: 'Enter a Bangladeshi mobile number, such as 01712345678, or leave it empty.',
} as const;

export const PASSWORD_COPY = {
  heading: password.title,
  intro: password.intro,
} as const;

export const DEVICES_COPY = {
  heading: devices.title,
  intro: devices.intro,
  thisDevice: devices.thisDevice,
  deviceOn: devices.deviceOn,
  unknown: devices.unknownDevice,
  lastActive: devices.lastActive,
  signedIn: devices.signedIn,
  network: 'Network {address}',
  signOut: devices.signOut,
  signOutNamed: devices.signOutNamed,
  signingOut: devices.signingOut,
  signedOut: '{device} is signed out.',
  only: devices.only,
  loadError: devices.loadError,
  everywhere: {
    button: devices.everywhere.open,
    pending: devices.everywhere.pending,
    hint: 'This one too, so you will have to sign in again.',
    confirm: {
      question: devices.everywhere.title,
      warning: 'Every device, this one included, goes back to the sign-in page.',
      button: devices.everywhere.confirm,
      keep: devices.everywhere.keep,
    },
  },
} as const;
