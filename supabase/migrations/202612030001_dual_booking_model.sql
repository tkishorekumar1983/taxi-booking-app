-- Dual operating model: personal/family bookings and operator-managed customer bookings.
-- Store only a masked identifier suffix; never persist full Aadhaar/ID numbers here.
create extension if not exists pgcrypto;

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

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  customer_id uuid references public.booking_customers(id) on delete set null,
  booking_label text not null default '',
  operating_mode text not null default 'personal'
    check (operating_mode in ('personal','agency')),
  donation_amount numeric(10,2) not null default 0 check (donation_amount >= 0),
  darshan_fee numeric(10,2) not null default 0 check (darshan_fee >= 0),
  total_amount numeric(10,2) not null default 0 check (total_amount >= 0),
  status text not null default 'prepared'
    check (status in ('prepared','awaiting_portal','reference_recorded','verified','cancelled')),
  ttd_reference text,
  ttd_booking_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint booking_customer_owner_check
    check (customer_id is null or operating_mode = 'agency')
);

create table if not exists public.booking_pilgrims (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  full_name text not null,
  age integer check (age between 1 and 120),
  gender text,
  id_type text,
  id_last4 text check (id_last4 is null or id_last4 ~ '^[0-9A-Za-z]{4}$'),
  created_at timestamptz not null default now()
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

create index if not exists booking_customers_owner_idx on public.booking_customers(owner_id);
create index if not exists bookings_owner_created_idx on public.bookings(owner_id, created_at desc);
create index if not exists bookings_customer_idx on public.bookings(customer_id);
create index if not exists booking_pilgrims_booking_idx on public.booking_pilgrims(booking_id);
create index if not exists booking_donations_owner_idx on public.booking_donations(owner_id, created_at desc);

alter table public.booking_customers enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_pilgrims enable row level security;
alter table public.booking_donations enable row level security;

drop policy if exists "Owners manage their booking customers" on public.booking_customers;
create policy "Owners manage their booking customers" on public.booking_customers
for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "Owners manage their bookings" on public.bookings;
create policy "Owners manage their bookings" on public.bookings
for all to authenticated using (owner_id = auth.uid()) with check (
  owner_id = auth.uid()
  and (customer_id is null or exists (
    select 1 from public.booking_customers c
    where c.id = customer_id and c.owner_id = auth.uid()
  ))
);

drop policy if exists "Owners manage pilgrims for their bookings" on public.booking_pilgrims;
create policy "Owners manage pilgrims for their bookings" on public.booking_pilgrims
for all to authenticated using (exists (
  select 1 from public.bookings b where b.id = booking_id and b.owner_id = auth.uid()
)) with check (exists (
  select 1 from public.bookings b where b.id = booking_id and b.owner_id = auth.uid()
));

drop policy if exists "Owners manage their booking donations" on public.booking_donations;
create policy "Owners manage their booking donations" on public.booking_donations
for all to authenticated using (owner_id = auth.uid()) with check (
  owner_id = auth.uid()
  and (booking_id is null or exists (
    select 1 from public.bookings b where b.id = booking_id and b.owner_id = auth.uid()
  ))
);

grant select, insert, update, delete on public.booking_customers to authenticated;
grant select, insert, update, delete on public.bookings to authenticated;
grant select, insert, update, delete on public.booking_pilgrims to authenticated;
grant select, insert, update, delete on public.booking_donations to authenticated;
