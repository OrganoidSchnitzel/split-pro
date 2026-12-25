import { type Account } from 'next-auth';
import { encode as defaultEncode } from 'next-auth/jwt';

import { env } from '~/env';
import {
  authorizeLocalUser,
  localAuthJwtCallback,
  localAuthJwtOptions,
  localAuthProvider,
} from '~/server/localAuth';
import { createDatabaseUser } from '~/tests/helpers/databaseFactories';

import { db } from './database';

jest.mock('~/env', () => ({
  env: { ...jest.requireActual('~/env').env, INVITE_ONLY: false, DISABLE_EMAIL_SIGNUP: false },
}));

const mutableEnv = env as { INVITE_ONLY: boolean; DISABLE_EMAIL_SIGNUP: boolean };
const secret = 'test-secret';

describe('local auth', () => {
  beforeEach(() => {
    mutableEnv.INVITE_ONLY = false;
    mutableEnv.DISABLE_EMAIL_SIGNUP = false;
  });

  describe('authorizeLocalUser', () => {
    it('creates a normalized user with the schema defaults', async () => {
      const user = await authorizeLocalUser({ email: ' Alice@Home.LAN ', name: ' Alice ' });

      const stored = await db.user.findUniqueOrThrow({ where: { email: 'alice@home.lan' } });
      expect(user).toMatchObject({ id: stored.id, name: 'Alice', email: 'alice@home.lan' });
      expect(stored).toMatchObject({
        name: 'Alice',
        currency: 'USD',
        preferredLanguage: '',
        hiddenFriendIds: [],
        emailVerified: null,
        deletedAt: null,
      });
    });

    it('falls back to the email prefix when no display name is given', async () => {
      expect(await authorizeLocalUser({ email: 'bob@home.lan', name: '' })).toMatchObject({
        name: 'bob',
      });
    });

    it('signs in an existing user without renaming them', async () => {
      const existing = await createDatabaseUser(db, { name: 'Carol', email: 'carol@home.lan' });

      expect(await authorizeLocalUser({ email: 'CAROL@home.lan', name: 'Other' })).toMatchObject({
        id: existing.id,
        name: 'Carol',
      });
      expect(await db.user.count()).toBe(1);
    });

    it('creates a single user for concurrent first sign-ins', async () => {
      const users = await Promise.all(
        [1, 2, 3].map(() => authorizeLocalUser({ email: 'dave@home.lan' })),
      );

      expect(new Set(users.map((user) => user?.id)).size).toBe(1);
    });

    it.each([
      undefined,
      {},
      { email: 'not-an-email' },
      { email: 'a@home.lan', name: 'x'.repeat(101) },
    ])('rejects invalid credentials %p', async (credentials) => {
      expect(await authorizeLocalUser(credentials)).toBeNull();
      expect(await db.user.count()).toBe(0);
    });

    it.each(['INVITE_ONLY', 'DISABLE_EMAIL_SIGNUP'] as const)(
      'with %s admits existing users but no new ones',
      async (flag) => {
        const existing = await createDatabaseUser(db, { email: 'erin@home.lan' });
        mutableEnv[flag] = true;

        await expect(authorizeLocalUser({ email: 'new@home.lan' })).rejects.toThrow(
          'SignupDisabled',
        );
        expect(await authorizeLocalUser({ email: 'erin@home.lan' })).toMatchObject({
          id: existing.id,
        });
        expect(await db.user.count()).toBe(1);
      },
    );
  });

  describe('session', () => {
    it('uses a database session token as the cookie value', async () => {
      const user = (await authorizeLocalUser({ email: 'frank@home.lan' }))!;
      const account = {
        type: 'credentials',
        provider: localAuthProvider().id,
        providerAccountId: String(user.id),
      } as Account;

      const token = await localAuthJwtCallback!({ token: {}, user, account });
      const cookie = await localAuthJwtOptions!.encode!({ token, secret });

      const session = await db.session.findUniqueOrThrow({ where: { sessionToken: cookie } });
      expect(session.userId).toBe(user.id);
      expect(session.expires.getTime()).toBeGreaterThan(Date.now() + 29 * 24 * 60 * 60 * 1000);
    });

    it('leaves tokens of other providers untouched', async () => {
      const user = (await authorizeLocalUser({ email: 'grace@home.lan' }))!;
      const account = { type: 'oauth', provider: 'google', providerAccountId: 'x' } as Account;
      const token = { value: 'state' };

      expect(await localAuthJwtCallback!({ token, user, account })).toBe(token);
      expect(await db.session.count()).toBe(0);

      const encoded = await localAuthJwtOptions!.encode!({ token, secret });
      expect(await localAuthJwtOptions!.decode!({ token: encoded, secret })).toMatchObject(token);
      const byLibrary = await defaultEncode({ token, secret });
      expect(await localAuthJwtOptions!.decode!({ token: byLibrary, secret })).toMatchObject(token);
    });
  });
});
