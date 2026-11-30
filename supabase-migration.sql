-- Future.id: Supabase schema + RLS migration
-- Jalankan sekali di Supabase Dashboard > SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null unique,
  nis text unique,
  role text not null default 'student' check (role in ('student','counselor','admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.career_assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  result_code text,
  result_summary text,
  created_at timestamptz not null default now()
);
create table if not exists public.career_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  goal text not null,
  next_step text not null,
  target_date date,
  status text not null default 'planned',
  created_at timestamptz not null default now()
);
create table if not exists public.consultation_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  counselor_id uuid references public.profiles(id) on delete set null,
  topic text not null,
  message text not null,
  status text not null default 'pending' check (status in ('pending','scheduled','completed','cancelled')),
  scheduled_at timestamptz,
  private_notes text,
  created_at timestamptz not null default now()
);
create table if not exists public.career_resources (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'career',
  description text,
  content_url text,
  published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.career_fields (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  skills text[] not null default '{}',
  education_path text,
  created_at timestamptz not null default now()
);

-- Add missing columns safely when upgrading an earlier Future.id schema.
alter table public.profiles add column if not exists full_name text not null default '';
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists nis text;
alter table public.profiles add column if not exists role text not null default 'student';
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.career_assessments add column if not exists answers jsonb not null default '{}'::jsonb;
alter table public.career_assessments add column if not exists result_code text;
alter table public.career_assessments add column if not exists result_summary text;
alter table public.career_plans add column if not exists target_date date;
alter table public.career_plans add column if not exists status text not null default 'planned';
alter table public.consultation_requests add column if not exists counselor_id uuid references public.profiles(id) on delete set null;
alter table public.consultation_requests add column if not exists scheduled_at timestamptz;
alter table public.consultation_requests add column if not exists private_notes text;
alter table public.consultation_requests add column if not exists status text not null default 'pending';
alter table public.career_resources add column if not exists created_by uuid references public.profiles(id) on delete set null;
alter table public.career_resources add column if not exists published boolean not null default false;
alter table public.career_fields add column if not exists skills text[] not null default '{}';
alter table public.career_fields add column if not exists education_path text;

create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.guard_profile_changes()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is not null and public.current_user_role() <> 'admin' then
    if new.role is distinct from old.role or new.email is distinct from old.email then
      raise exception 'Hanya Admin yang dapat mengubah role atau email akun.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists guard_profile_changes on public.profiles;
create trigger guard_profile_changes before update on public.profiles
for each row execute function public.guard_profile_changes();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, nis, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    lower(new.email),
    nullif(new.raw_user_meta_data->>'nis',''),
    'student'
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Replace existing policies (including the earlier "profile self read") so no old
-- permissive policy accidentally overrides the access rules below.
do $$
declare p record;
begin
  for p in select schemaname, tablename, policyname from pg_policies
    where schemaname='public' and tablename in
      ('profiles','career_assessments','career_plans','consultation_requests','career_resources','career_fields')
  loop
    execute format('drop policy if exists %I on %I.%I',p.policyname,p.schemaname,p.tablename);
  end loop;
end $$;

alter table public.profiles enable row level security;
alter table public.career_assessments enable row level security;
alter table public.career_plans enable row level security;
alter table public.consultation_requests enable row level security;
alter table public.career_resources enable row level security;
alter table public.career_fields enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.career_assessments to authenticated;
grant select, insert, update, delete on public.career_plans to authenticated;
grant select, insert, update, delete on public.consultation_requests to authenticated;
grant select, insert, update, delete on public.career_resources to authenticated;
grant select, insert, update, delete on public.career_fields to authenticated;

-- Profiles: students can edit their own basic profile; staff can view relevant accounts.
create policy profiles_read on public.profiles for select to authenticated using (
  id = auth.uid() or public.current_user_role() = 'admin'
  or (public.current_user_role() = 'counselor' and role = 'student')
  or (public.current_user_role() = 'student' and role = 'counselor')
);
create policy profiles_update on public.profiles for update to authenticated using (
  id = auth.uid() or public.current_user_role() = 'admin'
) with check (
  id = auth.uid() or public.current_user_role() = 'admin'
);
create policy profiles_admin_delete on public.profiles for delete to authenticated using (public.current_user_role() = 'admin');

-- Assessments and plans: owner writes; counselors/admins can monitor.
create policy assessments_read on public.career_assessments for select to authenticated using (
  user_id = auth.uid() or public.current_user_role() in ('counselor','admin')
);
create policy assessments_insert on public.career_assessments for insert to authenticated with check (user_id = auth.uid());
create policy assessments_update on public.career_assessments for update to authenticated using (user_id = auth.uid() or public.current_user_role()='admin') with check (user_id = auth.uid() or public.current_user_role()='admin');
create policy assessments_delete on public.career_assessments for delete to authenticated using (user_id = auth.uid() or public.current_user_role()='admin');
create policy plans_read on public.career_plans for select to authenticated using (
  user_id = auth.uid() or public.current_user_role() in ('counselor','admin')
);
create policy plans_insert on public.career_plans for insert to authenticated with check (user_id = auth.uid());
create policy plans_update on public.career_plans for update to authenticated using (user_id = auth.uid() or public.current_user_role()='admin') with check (user_id = auth.uid() or public.current_user_role()='admin');
create policy plans_delete on public.career_plans for delete to authenticated using (user_id = auth.uid() or public.current_user_role()='admin');

-- Counseling: student selects a real counselor account; only that counselor and the student see the request.
create policy consultations_read on public.consultation_requests for select to authenticated using (
  student_id = auth.uid() or counselor_id = auth.uid() or public.current_user_role()='admin'
);
create policy consultations_insert on public.consultation_requests for insert to authenticated with check (
  student_id = auth.uid() and exists (
    select 1 from public.profiles p where p.id = counselor_id and p.role = 'counselor'
  )
);
create policy consultations_update on public.consultation_requests for update to authenticated using (
  counselor_id = auth.uid() or public.current_user_role()='admin'
) with check (counselor_id = auth.uid() or public.current_user_role()='admin');
create policy consultations_student_cancel on public.consultation_requests for delete to authenticated using (
  student_id = auth.uid() or public.current_user_role()='admin'
);

-- Published materials are visible to signed-in students; staff manage content.
create policy resources_read on public.career_resources for select to authenticated using (
  published = true or public.current_user_role() in ('counselor','admin')
);
create policy resources_insert on public.career_resources for insert to authenticated with check (
  public.current_user_role() in ('counselor','admin') and created_by = auth.uid()
);
create policy resources_update on public.career_resources for update to authenticated using (
  public.current_user_role()='admin' or (public.current_user_role()='counselor' and created_by=auth.uid())
) with check (
  public.current_user_role()='admin' or (public.current_user_role()='counselor' and created_by=auth.uid())
);
create policy resources_delete on public.career_resources for delete to authenticated using (
  public.current_user_role()='admin' or (public.current_user_role()='counselor' and created_by=auth.uid())
);

create policy fields_read on public.career_fields for select to authenticated using (true);
create policy fields_insert on public.career_fields for insert to authenticated with check (public.current_user_role() in ('counselor','admin'));
create policy fields_update on public.career_fields for update to authenticated using (public.current_user_role() in ('counselor','admin')) with check (public.current_user_role() in ('counselor','admin'));
create policy fields_delete on public.career_fields for delete to authenticated using (public.current_user_role() in ('counselor','admin'));

create index if not exists idx_assessments_user_created on public.career_assessments(user_id,created_at desc);
create index if not exists idx_plans_user_created on public.career_plans(user_id,created_at desc);
create index if not exists idx_consult_student_created on public.consultation_requests(student_id,created_at desc);
create index if not exists idx_consult_counselor_created on public.consultation_requests(counselor_id,created_at desc);
create index if not exists idx_resources_published_created on public.career_resources(published,created_at desc);
