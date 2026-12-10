-- Migration historique, archivée le 3 décembre 2026. Remplacée par supabase/migrations/20261203100000_schema_initial.sql : ne jamais la rejouer.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.users
    where id = (select auth.uid()) and role = 'admin'
  );
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

revoke all on table public.users from anon;
revoke insert, update, delete, truncate, references, trigger on table public.users from authenticated;

drop policy if exists users_self on public.users;
drop policy if exists users_admin_all on public.users;

create policy users_select on public.users
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

drop policy if exists projects_owner on public.projects;

create policy projects_owner on public.projects
  for all to authenticated
  using (charge_id = (select auth.uid()) or (select private.is_admin()))
  with check (charge_id = (select auth.uid()) or (select private.is_admin()));

revoke execute on function public.handle_new_user() from public, anon, authenticated;

alter function public.update_updated_at() set search_path = '';
