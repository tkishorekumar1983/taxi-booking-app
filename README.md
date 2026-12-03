# Taxi Booking App — Dual Booking Assistant

## Operating model
This release is being prepared for both workflows:
- **Personal / Family:** prepare and track bookings for the signed-in account.
- **Agency / Multiple Customers:** maintain separate customer records and associate each booking with a customer owned by the signed-in operator.

The current screens and navigation are retained. The agency customer selector and full Supabase-backed booking synchronization are staged as the next integration step.

## Supabase setup
1. Create or use the existing Supabase project.
2. Confirm the existing `public.profiles` table and authentication setup.
3. Run `supabase/migrations/202612030001_dual_booking_model.sql` in the Supabase SQL Editor. This adds owner-scoped customer, booking, pilgrim, and donation tables with Row Level Security.
4. Keep the service-role key only in server-side secrets. Never expose it in browser code.
5. Keep the project URL and publishable/anon key in `supabase-config.js`.

## Booking and payment boundaries
- The app prepares booking information and opens the official TTD portal for the user.
- The user must complete the TTD booking and payment directly on the official portal.
- A reference entered into this app is **recorded**, not independently verified. Do not treat it as confirmed until checked against the official TTD account/receipt.
- Quota values in the current Admin screen are internal notes, not a live TTD feed.
- No automated portal login, queue interaction, form submission, payment, or bypass of TTD controls is implemented.
- Live availability and authoritative confirmation require an authorized TTD API or written integration permission.

## Privacy
- New queue records mask government ID values before storing them in browser localStorage.
- PAN is validated during entry, but only its final four characters are retained in local donation history.
- The database schema stores only an ID suffix for pilgrims; it has no column for full Aadhaar/ID numbers.
- Do not upload or store full identity documents unless a separately reviewed, access-controlled workflow is introduced.

## Current implementation status
- Existing interface retained.
- Simulated local-quota “success” and auto-fire behavior replaced with a manual official-portal handoff.
- Booking status now distinguishes prepared, awaiting portal, reference recorded, and cancelled.
- Secure owner-scoped Supabase schema added for personal and agency workflows.
- The current browser queue is still localStorage-backed. The next phase must connect the screens to the new Supabase tables, add the customer selector, and test RLS using separate user accounts before production use.
