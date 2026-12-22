create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_full_name text;
  v_mobile text;
begin
  v_role := coalesce(new.raw_user_meta_data ->> 'role', '');
  v_full_name := trim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  v_mobile := regexp_replace(coalesce(new.raw_user_meta_data ->> 'mobile', ''), '\D', '', 'g');

  if v_role not in ('small-farmer', 'farmer', 'buyer') then
    raise exception 'invalid KrishiConnect portal role';
  end if;
  if length(v_full_name) < 2 then
    raise exception 'full_name is required';
  end if;
  if v_mobile !~ '^[6-9][0-9]{9}$' then
    raise exception 'valid mobile number is required';
  end if;

  insert into public.profiles (
    id,
    auth_user_id,
    role,
    full_name,
    mobile,
    email,
    address,
    role_details
  )
  values (
    new.id,
    new.id,
    v_role,
    v_full_name,
    v_mobile,
    lower(coalesce(new.email, '')),
    coalesce(new.raw_user_meta_data -> 'address', '{}'::jsonb),
    coalesce(new.raw_user_meta_data -> 'role_details', '{}'::jsonb)
  )
  on conflict (auth_user_id) do update set
    role = excluded.role,
    full_name = excluded.full_name,
    mobile = excluded.mobile,
    email = excluded.email,
    address = excluded.address,
    role_details = excluded.role_details,
    updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

create unique index if not exists profiles_mobile_unique
on public.profiles(mobile)
where mobile is not null;

create or replace function public.is_mobile_available(p_mobile text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
    from public.profiles
    where mobile = regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g')
  );
$$;

grant execute on function public.is_mobile_available(text) to anon, authenticated;
