# Nova Auth deployment

Nova Auth is a standalone client application under `/novaauth`. It deliberately does not use or replace the existing ScriptHub application at `/`.

## Database

Apply `supabase/migrations/20260831195235_nova_auth_foundation.sql` through the repository migration command:

```powershell
$env:SUPABASE_ACCESS_TOKEN = '<Supabase personal access token>'
npm run db:apply
```

The migration creates isolated `nova_*` tables, restrictive RLS policies, plan definitions, high-entropy hashed activation keys, atomic redemption and admin-key RPCs, audit logs, and the profile-sync trigger. The first verified account using `tactu1232@gmail.com` receives the `super_admin` role. This assignment is enforced in the database trigger, not by client input.

## Supabase Auth setup

In the Supabase dashboard, add the production redirect URLs for:

- `https://scripthub.online/novaauth/verify-email`
- `https://scripthub.online/novaauth/reset-password`
- `https://scripthub.online/novaauth/oauth/callback`

Enable the Discord provider and configure its callback URL in Discord as supplied by Supabase. The client sends users back to `/novaauth/oauth/callback` after the provider completes.

The app uses real Supabase Auth sessions, password reset, email confirmation, and Discord OAuth. Supabase Auth currently stores password hashes with bcrypt; an Argon2id requirement would need a separate identity provider or custom auth service, rather than a client-side change.

## Verification

```powershell
npm run check:novaauth
```

Open `/novaauth/` to verify sign-in, then apply the migration before testing authenticated routes, plan redemption, or key generation.
