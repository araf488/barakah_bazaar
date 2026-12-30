import { UserRole } from '../../infra/prisma/prisma-client';
import { buildStaffInvitationEmail } from './staff-invitation.email';

const LINK = 'https://shop.example.com/admin/accept-invitation?token=abc_-9';

const invite = (role: UserRole) =>
  buildStaffInvitationEmail({ to: 'new@example.com', role, link: LINK, validDays: 7 });

describe('buildStaffInvitationEmail', () => {
  it('carries the link in both versions, and how long it lasts', () => {
    const message = invite(UserRole.OPS);

    expect(message.to).toBe('new@example.com');
    expect(message.body).toContain(`create your account:\n${LINK}\n`);
    expect(message.html).toContain(`href="${LINK}"`);
    expect(message.html).toContain('The invitation is valid for 7 days.');
  });

  it.each([
    [UserRole.SUPER_ADMIN, 'Super admin'],
    [UserRole.OPS, 'Operations'],
    [UserRole.WAREHOUSE, 'Warehouse'],
    [UserRole.MARKETING, 'Marketing'],
    [UserRole.SUPPORT, 'Support'],
  ])('names the role %s as the portal does', (role, name) => {
    expect(invite(role).body).toContain(`Your role is ${name}.`);
  });

  it('is in English, like the portal, and greets nobody by a made-up name', () => {
    const message = invite(UserRole.SUPPORT);

    expect(message.html).toContain('<html lang="en">');
    expect(message.body.startsWith('Hello,\n')).toBe(true);
  });
});
