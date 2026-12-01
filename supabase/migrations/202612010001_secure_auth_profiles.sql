create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  user_id text unique,
  full_name text not null default '',
  email text not null unique,
  role text not null default 'user' check (role in ('admin','user')),
  mobile text, gender text, dob date, age integer, address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.current_user_is_admin()
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.profiles where id=auth.uid() and role='admin'); $$;

drop policy if exists "Read own profile or admin reads all" on public.profiles;
create policy "Read own profile or admin reads all" on public.profiles
for select to authenticated using (id=auth.uid() or public.current_user_is_admin());

drop policy if exists "Admins update profiles" on public.profiles;
create policy "Admins update profiles" on public.profiles
for update to authenticated using (public.current_user_is_admin())
with check (public.current_user_is_admin());

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
  insert into public.profiles(id,email,full_name,user_id)
  values(new.id,new.email,coalesce(new.raw_user_meta_data->>'full_name',''),
         coalesce(new.raw_user_meta_data->>'user_id',new.id::text))
  on conflict(id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users
for each row execute procedure public.handle_new_auth_user();
grant select,update on public.profiles to authenticated;
