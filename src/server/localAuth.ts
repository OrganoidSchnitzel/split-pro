import { randomUUID } from 'node:crypto';

import { type NextAuthOptions, type User } from 'next-auth';
import { decode, encode } from 'next-auth/jwt';
import CredentialsProvider from 'next-auth/providers/credentials';
import { z } from 'zod';

import { env } from '~/env';
import { toSessionUser } from '~/server/api/apiKey';
import { db } from '~/server/db';

/**
 * Passwordless local sign-in, enabled only by ENABLE_LOCAL_AUTH.
 *
 * There is NO proof of identity here: anyone who can reach the instance can sign in as any user by
 * typing their email address. It is meant for trusted private networks only.
 */

const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // NextAuth's default session lifetime

const localCredentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.string().email()),
  name: z.string().trim().max(100).optional(),
});

/** Finds the user by email, or creates one the way the other sign-up paths do. */
export const authorizeLocalUser = async (
  credentials: Record<string, unknown> | undefined,
): Promise<User | null> => {
  const parsed = localCredentialsSchema.safeParse(credentials);
  if (!parsed.success) {
    return null;
  }
  const { email, name } = parsed.data;

  const existingUser = await db.user.findUnique({ where: { email } });
  if (existingUser) {
    return toNextAuthUser(existingUser);
  }

  // Credentials sign-in bypasses the adapter's createUser, so signup locks are enforced here.
  if (env.INVITE_ONLY || env.DISABLE_EMAIL_SIGNUP) {
    throw new Error('SignupDisabled');
  }

  // Upsert, because two concurrent first sign-ins may both miss the lookup above.
  // Other fields use schema defaults; emailVerified stays null as nothing was verified.
  const user = await db.user.upsert({
    where: { email },
    update: {},
    create: { email, name: name || email.split('@')[0] },
  });
  return toNextAuthUser(user);
};

const toNextAuthUser = (user: Parameters<typeof toSessionUser>[0]) =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  toSessionUser(user) as User;

export const localAuthProvider = () =>
  CredentialsProvider({
    name: 'Local',
    credentials: {
      email: { label: 'Email', type: 'email' },
      name: { label: 'Display name', type: 'text' },
    },
    authorize: authorizeLocalUser,
  });

/**
 * NextAuth always issues a JWT for credentials sign-ins, while this app looks its session cookie up
 * in the Session table. So create a regular database session and use its token as the cookie value.
 * Every session reader, sign-out and account deletion then work as with the other providers.
 *
 * With database sessions, NextAuth calls these hooks only for credentials sign-ins. OAuth
 * state/PKCE cookies use the library's own encode, and tokens without our marker pass through.
 *
 * Do not set `session.strategy: 'database'` explicitly: it is already implied by the adapter, and
 * NextAuth rejects the explicit form when credentials is the only provider.
 */
export const localAuthJwtCallback: NonNullable<NextAuthOptions['callbacks']>['jwt'] = async ({
  token,
  user,
  account,
}) => {
  if ('credentials' !== account?.type) {
    return token;
  }

  const { sessionToken } = await db.session.create({
    data: {
      sessionToken: randomUUID(),
      userId: Number(user.id),
      expires: new Date(Date.now() + SESSION_MAX_AGE_MS),
    },
  });
  return { ...token, databaseSessionToken: sessionToken };
};

export const localAuthJwtOptions: NextAuthOptions['jwt'] = {
  encode: (params) => {
    const sessionToken = params.token?.databaseSessionToken;
    return 'string' === typeof sessionToken ? sessionToken : encode(params);
  },
  decode,
};
