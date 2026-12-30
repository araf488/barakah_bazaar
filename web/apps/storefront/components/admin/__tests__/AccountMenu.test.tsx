import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/admin/actions', () => ({ staffSignOutAction: vi.fn() }));

const { AccountMenu } = await import('../AccountMenu');

const show = () => {
  render(
    <>
      <AccountMenu name="Rahim Uddin" email="rahim@barakah.test" role="Operations" />
      <button type="button">Elsewhere</button>
    </>,
  );
  return screen.getByRole('button', { name: 'Account menu, Rahim Uddin' });
};
const menu = () => screen.queryByRole('navigation', { name: 'Your account' });

describe('AccountMenu', () => {
  it('is closed until its icon is pressed, and closes on a second press', () => {
    const icon = show();
    expect(menu()).toBeNull();
    expect(icon).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(icon);
    expect(menu()).toBeInTheDocument();
    expect(icon).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(icon.getAttribute('aria-controls')!)).toContainElement(menu());

    fireEvent.click(icon);
    expect(menu()).toBeNull();
  });

  it('says who is signed in, and leads to their pages, the shop and the way out', () => {
    fireEvent.click(show());

    expect(screen.getByText('rahim@barakah.test')).toBeInTheDocument();
    expect(screen.getByText('Operations')).toBeInTheDocument();
    const links = within(menu()!).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Your profile', '/admin/account'],
      ['Password and devices', '/admin/account/security'],
      ['View the shop', '/en/'],
    ]);
    const signOut = screen.getByRole('button', { name: 'Sign out' });
    expect(signOut.closest('form')).toHaveAttribute('action');
  });

  it('closes on Escape and gives the focus back to the icon', () => {
    const icon = show();
    fireEvent.click(icon);
    const link = screen.getByRole('link', { name: 'Your profile' });
    link.focus();

    fireEvent.keyDown(link, { key: 'a' });
    expect(menu()).toBeInTheDocument();
    fireEvent.keyDown(link, { key: 'Escape' });
    expect(menu()).toBeNull();
    expect(icon).toHaveFocus();
  });

  it('closes on a press outside it, not on one inside', () => {
    fireEvent.click(show());

    fireEvent.pointerDown(screen.getByText('rahim@barakah.test'));
    expect(menu()).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(menu()).toBeNull();
  });

  it('closes once the focus has moved on, and stays while it moves inside', () => {
    fireEvent.click(show());
    const [first, second] = within(menu()!).getAllByRole('link');

    fireEvent.blur(first!, { relatedTarget: second });
    expect(menu()).toBeInTheDocument();
    fireEvent.blur(second!, { relatedTarget: null });
    expect(menu()).toBeInTheDocument();
    fireEvent.blur(second!, {
      relatedTarget: screen.getByRole('button', { name: 'Elsewhere' }),
    });
    expect(menu()).toBeNull();
  });

  it('closes when a page is chosen from it', () => {
    fireEvent.click(show());

    fireEvent.click(screen.getByRole('link', { name: 'Password and devices' }));
    expect(menu()).toBeNull();
  });
});
