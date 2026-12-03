-- Compatibility migration for the existing Taxi Booking App Supabase schema.
-- Safe to run after the original dual-booking migration stopped part-way through.
-- Does not drop tables or delete existing booking/pilgrim rows.

begin;

create extension if not exists pgcrypto;

-- BOOKINGS: retain legacy columns (user_id, label, booking_mode, arm_at).
alter table public.bookings
  add column if not exists owner_id uuid references auth.users(id) on delete cascade,
  add column if not exists customer_id uuid,
  add column if not exists booking_label text,
  add column if not exists operating_mode text,
  add column if not exists darshan_fee numeric(10,2) not null default 0,
  add column if not exists total_amount numeric(10,2) not null default 0,
  add column if not exists ttd_reference text,
  add column if not exists ttd_booking_date date,
  add column if not exists notes text;

update public.bookings
set owner_id = user_id
where owner_id is null and user_id is not null;

update public.bookings
set booking_label = coalesce(nullif(booking_label, ''), label, ''),
    operating_mode = case
      when lower(coalesce(booking_mode, '')) = 'agency' then 'agency'
      else 'personal'
    end,
    total_amount = coalesce(total_amount, 0) + coalesce(donation_amount, 0)
where booking_label is null or operating_mode is null;

-- The old table is currently empty, but fail safely rather than silently
-- assigning records to an unknown owner if that changes before this runs.
do $$
begin
  if exists (select 1 from public.bookings where owner_id is null) then
    raise exception 'Cannot enforce booking ownership: some bookings have no matching user_id/owner_id.';
  end if;
end $$;

alter table public.bookings alter column owner_id set not null;
alter table public.bookings alter column booking_label set default '';
alter table public.bookings alter column booking_label set not null;
alter table public.bookings alter column operating_mode set default 'personal';
alter table public.bookings alter column operating_mode set not null;

-- Replace legacy CHECK constraints on status/booking_mode only; preserve
-- primary keys, foreign keys, and unrelated constraints.
do $$
declare c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.bookings'::regclass
      and contype = 'c'
      and (pg_get_constraintdef(oid) ilike '%status%'
        or pg_get_constraintdef(oid) ilike '%booking_mode%'
        or pg_get_constraintdef(oid) ilike '%operating_mode%')
  loop
    execute format('alter table public.bookings drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.bookings
  add constraint bookings_operating_mode_check
  check (operating_mode in ('personal', 'agency')),
  add constraint bookings_status_check
  check (status in ('prepared','awaiting_portal','reference_recorded','verified','cancelled'));

-- PILGRIMS: retain legacy pilgrim_name and pilgrim_count columns.
alter table public.booking_pilgrims
  add column if not exists full_name text,
  add column if not exists age integer,
  add column if not exists gender text,
  add column if not exists id_type text,
  add column if not exists id_last4 text;

update public.booking_pilgrims
set full_name = coalesce(full_name, pilgrim_name)
where full_name is null and pilgrim_name is not null;

alter table public.booking_pilgrims
  add constraint booking_pilgrims_age_check
  check (age is null or age between 1 and 120);

alter table public.booking_pilgrims
  add constraint booking_pilgrims_id_last4_check
  check (id_last4 is null or id_last4 ~ '^[0-9A-Za-z]{4}$');

-- CUSTOMER AND DONATION TABLES used by the current application.
create table if not exists public.booking_customers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null,
  phone text,
  email text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.booking_donations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete set null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  amount numeric(10,2) not null check (amount > 0),
  pan_last4 text,
  status text not null default 'prepared'
    check (status in ('prepared','awaiting_payment','payment_reference_recorded','verified','cancelled')),
  payment_reference text,
  scheduled_at timestamptz,
  created_at timestamptz not null default now()
);

-- Link agency customers to bookings only when the customer belongs to the
-- same owner. A composite FK enforces this at the database level.
create unique index if not exists booking_customers_id_owner_uidx
  on public.booking_customers(id, owner_id);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'bookings_customer_owner_fk'
      and conrelid = 'public.bookings'::regclass
  ) then
    alter table public.bookings
      add constraint bookings_customer_owner_fk
      foreign key (customer_id, owner_id)
      references public.booking_customers(id, owner_id)
      on delete set null;
  end if;
end $$;

create index if not exists booking_customers_owner_idx
  on public.booking_customers(owner_id);
create index if not exists bookings_owner_created_idx
  on public.bookings(owner_id, created_at desc);
create index if not exists booking_pilgrims_booking_idx
  on public.booking_pilgrims(booking_id);
create index if not exists booking_donations_owner_idx
  on public.booking_donations(owner_id, created_at desc);

-- RLS: remove the old user_id-based booking policies and install owner_id
-- policies matching the current client. Existing RLS remains enabled.
drop policy if exists "Users create own bookings" on public.bookings;
drop policy if exists "Users read own bookings" on public.bookings;
drop policy if exists "Users update own bookings" on public.bookings;
drop policy if exists "Users delete own bookings" on public.bookings;
drop policy if exists "Users access own pilgrims" on public.booking_pilgrims;

alter table public.bookings enable row level security;
alter table public.booking_pilgrims enable row level security;
alter table public.booking_customers enable row level security;
alter table public.booking_donations enable row level security;

drop policy if exists "Owners manage their bookings" on public.bookings;
create policy "Owners manage their bookings" on public.bookings
for all to authenticated
using (owner_id = auth.uid())
with check (
  owner_id = auth.uid()
  and (customer_id is null or exists (
    select 1 from public.booking_customers c
    where c.id = customer_id and c.owner_id = auth.uid()
  ))
);

drop policy if exists "Owners manage pilgrims for their bookings" on public.booking_pilgrims;
create policy "Owners manage pilgrims for their bookings" on public.booking_pilgrims
for all to authenticated
using (exists (
  select 1 from public.bookings b
  where b.id = booking_id and b.owner_id = auth.uid()
))
with check (exists (
  select 1 from public.bookings b
  where b.id = booking_id and b.owner_id = auth.uid()
));

drop policy if exists "Owners manage their booking customers" on public.booking_customers;
create policy "Owners manage their booking customers" on public.booking_customers
for all to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

drop policy if exists "Owners manage their booking donations" on public.booking_donations;
create policy "Owners manage their booking donations" on public.booking_donations
for all to authenticated
using (owner_id = auth.uid())
with check (
  owner_id = auth.uid()
  and (booking_id is null or exists (
    select 1 from public.bookings b
    where b.id = booking_id and b.owner_id = auth.uid()
  ))
);

grant select, insert, update, delete on public.bookings to authenticated;
grant select, insert, update, delete on public.booking_pilgrims to authenticated;
grant select, insert, update, delete on public.booking_customers to authenticated;
grant select, insert, update, delete on public.booking_donations to authenticated;

commit;
