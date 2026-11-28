-- PRUEBA de 20261128000100_mismo_usuario_varios_restaurantes.sql (la corre "Probar SQL"; se deshace sola).
begin;
-- ============================================================================
-- El mismo usuario en varios restaurantes (2026-11-28).
--
-- Antes: users.username era único en toda la tabla, así que una persona con dos restaurantes
-- (el hermano de Jeanca: Origen y Fire) tenía que tener "Frank" en uno y "Frank1" en el otro.
-- Ahora: el usuario se puede repetir, pero SOLO entre las membresías de la misma cuenta
-- (mismo auth_user_id). Dos personas distintas siguen sin poder tener el mismo usuario,
-- porque correo_para_entrar() lo usa para saber con qué cuenta entrar.
--
-- Además, mis_restaurantes() devuelve el logo, para el selector de restaurante de la barra.
--
-- Deshacer: drop trigger users_usuario_de_una_persona on public.users;
--           drop function public.usuario_de_una_persona();
--           create unique index users_username_key on public.users (username);  (si no hay repetidos)
-- ============================================================================

-- 1) Quitar la regla vieja de "único en toda la tabla" (el nombre puede variar)
do $$
declare r record;
begin
  for r in select conname from pg_constraint
           where conrelid = 'public.users'::regclass and contype = 'u'
             and pg_get_constraintdef(oid) ilike '%(username)%' loop
    execute format('alter table public.users drop constraint %I', r.conname);
  end loop;
  for r in select indexname from pg_indexes
           where schemaname = 'public' and tablename = 'users'
             and indexdef ilike '%unique%' and indexdef ilike '%username%' loop
    execute format('drop index public.%I', r.indexname);
  end loop;
end $$;

create index if not exists users_username_lower on public.users (lower(username));

-- 2) La regla nueva: un usuario pertenece a una sola persona
create or replace function public.usuario_de_una_persona()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.username is null or trim(new.username) = '' then
    new.username := null;
    return new;
  end if;
  new.username := trim(new.username);
  -- Dos altas al tiempo con el mismo usuario: una espera a la otra
  perform pg_advisory_xact_lock(hashtext('username:' || lower(new.username)));
  if exists (
    select 1 from public.users o
    where o.id <> new.id and lower(o.username) = lower(new.username)
      and (new.auth_user_id is null or o.auth_user_id is distinct from new.auth_user_id)
  ) then
    raise exception 'El usuario "%" ya lo tiene otra persona', new.username using errcode = '23505';
  end if;
  return new;
end $$;

drop trigger if exists users_usuario_de_una_persona on public.users;
create trigger users_usuario_de_una_persona
  before insert or update of username, auth_user_id on public.users
  for each row execute function public.usuario_de_una_persona();

-- 3) Mis restaurantes, con logo
drop function if exists public.mis_restaurantes();
create function public.mis_restaurantes()
returns table (id uuid, name text, slug text, roles text[], logo_url text)
language sql stable security definer
set search_path = public
as $$
  select r.id, r.name, r.slug, u.roles, r.logo_url
  from public.users u join public.restaurants r on r.id = u.restaurant_id
  where u.auth_user_id = auth.uid() and u.active = true and coalesce(r.active, true)
  order by r.name
$$;
revoke all on function public.mis_restaurantes() from public, anon;
grant execute on function public.mis_restaurantes() to authenticated;

do $$
declare
  a record; b record; otro uuid; res text := ''; ok boolean;
begin
  select * into a from public.users where username is not null and auth_user_id is not null order by id limit 1;
  select * into b from public.users where username is not null and auth_user_id is not null and auth_user_id <> a.auth_user_id order by id limit 1;
  select id into otro from public.restaurants where id <> a.restaurant_id order by name limit 1;

  -- 1) misma persona, mismo usuario en otro restaurante: debe dejar
  begin
    insert into public.users (auth_user_id, restaurant_id, name, username, email, roles, active)
    values (a.auth_user_id, otro, a.name, upper(a.username), a.email, array['admin'], true);
    res := res || E'\n1 misma persona: OK (deja)';
  exception when others then res := res || E'\n1 misma persona: FALLA ' || sqlerrm; end;

  -- 2) otra persona con ese usuario: no debe dejar
  begin
    insert into public.users (auth_user_id, restaurant_id, name, username, email, roles, active)
    values (b.auth_user_id, otro, 'x', a.username, 'x@x.co', array['mesero'], true);
    res := res || E'\n2 otra persona (insert): FALLA (dejó)';
  exception when others then res := res || E'\n2 otra persona (insert): OK bloquea -> ' || sqlerrm; end;

  -- 3) cambiarle el usuario a otra persona por uno ajeno: no debe dejar
  begin
    update public.users set username = a.username where id = b.id;
    res := res || E'\n3 otra persona (update): FALLA (dejó)';
  exception when others then res := res || E'\n3 otra persona (update): OK bloquea -> ' || sqlerrm; end;

  -- 4) entrar con el usuario en el otro restaurante
  ok := public.correo_para_entrar((select slug from public.restaurants where id = otro), a.username) is not null;
  res := res || E'\n4 entrar en el otro restaurante: ' || case when ok then 'OK' else 'FALLA' end;

  -- 5) ¿quedó alguna regla única sobre username?
  res := res || E'\n5 indices unicos con username: ' || (select count(*) from pg_indexes where schemaname='public' and tablename='users' and indexdef ilike '%unique%' and indexdef ilike '%username%');

  -- 6) Origen y Fire hoy (sin correos)
  res := res || E'\n6 personal de origen/fire:' || coalesce((select string_agg(E'\n   ' || r.slug || ' · ' || coalesce(u.username,'(sin usuario)') || ' · ' || array_to_string(u.roles, ',') || ' · cuenta ' || left(u.auth_user_id::text, 8) || case when u.active then '' else ' (inactivo)' end, '' order by r.slug, u.username)
     from public.users u join public.restaurants r on r.id = u.restaurant_id where r.slug in ('origen','fire')), ' ninguno');

  raise exception 'RESULTADOS%', res;
end $$;
