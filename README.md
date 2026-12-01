# Taxi Booking App — Supabase-secured Authentication

## Supabase setup
1. Create a Supabase project.
2. Run `supabase/migrations/202612010001_secure_auth_profiles.sql` in the Supabase SQL Editor.
3. Deploy `supabase/functions/admin-create-user/index.ts` as the `admin-create-user` Edge Function.
4. Set Edge Function secrets: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Never expose the service-role key in browser code.
5. Set the project URL and anon/publishable key in `supabase-config.js`.
6. Create the first administrator through Supabase Authentication. Promote its profile using SQL Editor:
   `UPDATE public.profiles SET role = 'admin' WHERE email = 'YOUR_ADMIN_EMAIL';`
7. Sign in with that administrator email. Create additional accounts in Admin Control.

## Security
- Supabase Auth handles passwords; this app does not store or display passwords in localStorage.
- Profile access is protected by Row Level Security.
- Account creation and role changes run in a server-side Edge Function and require an authenticated administrator.
- Never reuse the old demo password. Reset any credentials previously exposed in old deployments.

## Existing app features
The existing dashboard, booking wizard, queue, donation interface, and theme are retained. Booking and quota state remain browser-local in this release; they are not yet shared across users or protected as server-side booking records.
