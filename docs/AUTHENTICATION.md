# AUTHENTICATION

SplitPro uses NextAuth for authentication. At least one provider must be configured.
Username and password login is not supported. Trusted private networks can opt in to
[passwordless local sign-in](#local-sign-in-no-password).

## Supported providers

- Email (magic link)
- OAuth (Authentik, Google)
- OIDC (Keycloak, or other custom provider)
- Local sign-in without a password (off by default, trusted networks only)

## Required environment variables

- `NEXTAUTH_SECRET`
- `NEXTAUTH_URL`

Provider-specific variables are listed in [CONFIGURATION](CONFIGURATION.md).

## OIDC callback

For generic OIDC providers, the callback URL uses the lowercased value of the
`OIDC_NAME` env var as the provider segment of the path:

```
https://<your-domain>/api/auth/callback/<provider-name>
```

`<provider-name>` defaults to `oidc` when `OIDC_NAME` is not set. For example,
with `OIDC_NAME=tinyauth` the callback URL is:

```
https://<your-domain>/api/auth/callback/tinyauth
```

## Provider setup notes

### Email (magic link)

- Configure SMTP settings (`FROM_EMAIL`, `EMAIL_SERVER_*`).
- Enable signups and invites if you want new users to join by email.

### Google OAuth

- Create OAuth credentials at https://console.cloud.google.com/.
- Set the authorized redirect URI to:

```
https://<your-domain>/api/auth/callback/google
```

### OIDC (Authentik/Keycloak/custom)

- Ensure the issuer is correct for your provider.
- Configure the callback URL shown above.

### Local sign-in (no password)

> [!WARNING]
> Anyone who can reach the instance can sign in as **any** user by typing their email address.
> Only enable this on a trusted private network, never on an instance reachable from the internet.

Set `ENABLE_LOCAL_AUTH=true` to sign in with just an email address, without SMTP or an external
provider. The email is only an identifier and is never contacted. Unknown addresses get a new
account, with an optional display name. Other configured providers keep working alongside it.

- Set `INVITE_ONLY=true` or `DISABLE_EMAIL_SIGNUP=true` once everyone has an account to stop new
  accounts from being created. Existing users, including friends added by email, can still sign in.
- Sign-ins create regular database sessions, so enabling or disabling the flag needs no migration
  and does not sign anyone out.

Plain HTTP works without extra cookie settings, because NextAuth only uses secure cookies when
`NEXTAUTH_URL` starts with `https://`. Example for a container port 3000 published as 30383:

```bash
ENABLE_LOCAL_AUTH=true
NEXTAUTH_URL="http://192.168.1.10:30383"      # exactly what you type in the browser
NEXTAUTH_URL_INTERNAL="http://127.0.0.1:3000" # the port inside the container
DEFAULT_HOMEPAGE="/balances"
```

Browsers only allow service workers, push notifications and clipboard access over HTTPS or on
`localhost`, so these features are unavailable over plain HTTP.

## Troubleshooting

- If you see "No providers configured", check your env vars and redeploy.
- Callback URL mismatches are usually caused by incorrect `NEXTAUTH_URL`.
- If sign-in works locally but not in production, set `NEXTAUTH_URL_INTERNAL`.

## Locking down an instance

To prevent new user signups and keep a closed instance:

- Set `DISABLE_EMAIL_SIGNUP=true` to prevent email signups.
- Set `ENABLE_SENDING_INVITES=false` to block invite emails.

You can still allow access via trusted OAuth or OIDC providers.
