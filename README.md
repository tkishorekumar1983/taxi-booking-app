# Taxi Booking App — Dual Booking Assistant

## Operating model
- **Personal / Family:** prepare and track bookings for the signed-in account.
- **Agency / Multiple Customers:** create customer records and associate each booking with a customer owned by the signed-in operator.
- Existing navigation and visual styling are retained.

## Supabase setup
1. Use the existing Supabase project and authentication configuration.
2. Run `supabase/migrations/202612030001_dual_booking_model.sql` in the Supabase SQL Editor.
3. Confirm the four new tables exist: `booking_customers`, `bookings`, `booking_pilgrims`, and `booking_donations`.
4. Keep the service-role key only in server-side secrets. Never expose it in browser code.
5. Keep the project URL and publishable/anon key in `supabase-config.js`.

## Current app workflow
- Booking records, pilgrim metadata, customer records, and donation preparation metadata are read from and written to Supabase.
- Row Level Security restricts each account to its own customer and booking records.
- Pilgrim ID data is reduced to the final four characters before it is sent to Supabase.
- Donation PAN data is validated in the browser but only the final four characters are saved.
- The user opens the official TTD portal and completes the booking/payment personally.
- A reference entered in the app is recorded, not independently verified. Do not treat it as confirmed until checked against the official TTD account/receipt.
- The Admin quota values remain internal notes, not a live TTD feed.
- No automated portal login, queue interaction, form submission, payment, or bypass of TTD controls is implemented.
- Live availability and authoritative confirmation require an authorized TTD API or written integration permission.

## Important migration note
The new SQL migration must be applied to Supabase before booking, customer, and donation persistence will work. If it has not been applied, the app displays a database readiness error and cannot save the new records.

## Privacy
- New booking records do not store full Aadhaar/ID numbers.
- PAN is never stored in full by this app.
- Do not upload or store full identity documents unless a separately reviewed, access-controlled workflow is introduced.

## Validation still required
Test with two separate user accounts to confirm RLS isolation, test personal and agency bookings, verify the migration is applied, and check the mobile layout before production deployment.


## Govinda Autofill (Free) preparation
- The Govinda Profiles workspace keeps reusable pilgrim metadata in browser local storage, scoped by the signed-in app account on that device.
- Saved metadata includes name, age, gender and ID proof type only. Full ID numbers are not saved in this profile library and are not sent to Supabase; enter them directly in the extension when managing its own profiles.
- Booking-specific preparation remains available in the booking wizard and queue. A saved local profile can prefill name, age, gender and ID type into a booking; the full ID number must be entered again for that booking.
- The app does not import, decrypt, edit, or write the extension's encrypted backup/vault. The provided backup format is encrypted and no documented individual-profile import API was established.
- To use the extension, open it from Chrome, add/update profiles using its own UI, select the matching family/group and press "Fill this page" on the TTD pilgrim page. Review details and complete CAPTCHA, Continue, submission and payment manually.
- Browser-local profile metadata is not encrypted by this app. Use this feature only on a trusted, access-controlled device; deleting browser site data removes these local profiles. Do not save highly sensitive data in profile notes (none are collected).
- This integration is a guided manual handoff, not direct extension-to-app synchronization. Direct synchronization requires a documented extension API or vendor-supported integration.


## Encrypted Govinda pilgrim profile vault
- Reusable profiles now include the complete ID proof number and are stored as an AES-GCM encrypted blob in browser local storage, scoped to the signed-in app account on that device.
- The encryption key is derived from a user-supplied password with PBKDF2-SHA-256 (310,000 iterations). The password is never persisted. A forgotten password cannot be recovered.
- Aadhaar numbers are validated locally with the existing Verhoeff checksum before saving. The full ID number remains excluded from Supabase booking rows; only the last four digits are persisted by the booking workflow.
- The profile vault is decrypted only after the user unlocks it. Browser-local data remains subject to device/browser compromise; use a strong unique password and a trusted device.
- Govinda Autofill (Free) advertises local pilgrim storage and one-click page filling, but its public listing does not document an app-to-extension API or individual-profile import interface. This app therefore does not claim automatic profile synchronization or write to the extension vault. Users must add/update profiles inside the extension itself and activate its Fill this page action.
