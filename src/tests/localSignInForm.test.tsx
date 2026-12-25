/** @jest-environment jsdom */

import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { signIn } from 'next-auth/react';
import { toast } from 'sonner';

import { LocalSignInForm } from '~/components/Auth/LocalSignInForm';
import { renderWithProviders } from '~/tests/helpers/render';

jest.mock('next-auth/react', () => ({
  ...jest.requireActual('next-auth/react'),
  signIn: jest.fn(),
}));
jest.mock('next-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));

const mockSignIn = jest.mocked(signIn as (...args: unknown[]) => Promise<unknown>);

const submit = async (email: string, name = '') => {
  const user = userEvent.setup();
  renderWithProviders(<LocalSignInForm providerId="credentials" callbackUrl="/groups" />);
  await user.type(screen.getByLabelText('auth.email_placeholder'), email);
  if (name) {
    await user.type(screen.getByLabelText('auth.local_name_placeholder'), name);
  }
  await user.click(screen.getByRole('button', { name: 'auth.local_sign_in' }));
};

describe('LocalSignInForm', () => {
  it('submits the email and display name to the local provider', async () => {
    mockSignIn.mockResolvedValue({ ok: false, error: 'CredentialsSignin' });
    await submit('alice@home.lan', 'Alice');

    await waitFor(() =>
      expect(mockSignIn).toHaveBeenCalledWith('credentials', {
        email: 'alice@home.lan',
        name: 'Alice',
        callbackUrl: '/groups',
        redirect: false,
      }),
    );
  });

  it('does not submit an invalid email', async () => {
    await submit('nope');

    expect(await screen.findByText('errors.valid_email')).toBeInTheDocument();
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it.each([
    ['SignupDisabled', 'errors.signup_disabled'],
    ['CredentialsSignin', 'errors.signin_failed'],
  ])('reports %s as %s', async (error, message) => {
    mockSignIn.mockResolvedValue({ ok: false, error });
    await submit('alice@home.lan');

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
  });
});
