-- ============================================================================
-- EANA Cuentas multi-restaurante (2026-11-25).
--
-- 1. Cada persona ve solo los restaurantes que tiene en contable_accesos (el admin puede tener varios).
-- 2. Los datos contables (cierres a mano, gastos, empleados, nómina y archivos) llevan restaurant_id y
--    solo los ve quien tiene acceso a ese restaurante.
-- 3. Los cierres de caja del POS se LEEN (nunca se escriben) con contable_cierres_pos(): ventas por medio
--    de pago, propinas y arqueo de cada caja cerrada. Así Cuentas ya no depende de registrar a mano.
--
-- No cambia ninguna tabla del POS: solo las contable_* y funciones nuevas.
-- Idempotente. Deshacer:
--   drop function if exists public.contable_cierres_pos(uuid, date, date), public.contable_restaurantes(),
--     public.contable_ve(uuid), public.contable_ve_texto(text), public.contable_comparte(uuid),
--     public.contable_crear_usuario(text, text, text, text, uuid);
--   drop table if exists public.contable_accesos;
--   alter table ... drop column restaurant_id (en las cuatro tablas) y volver a crear las políticas de 20261118002500.
-- ============================================================================

-- ── Accesos: quién ve qué restaurante ───────────────────────────────────────
create table if not exists public.contable_accesos (
  perfil_id uuid not null references public.contable_perfiles(id) on delete cascade,
  restaurant_id uuid not null,  -- id de restaurants (POS); sin llave foránea para no atar el POS a Cuentas
  creado timestamptz not null default now(),
  primary key (perfil_id, restaurant_id)
);
alter table public.contable_accesos enable row level security;

create or replace function public.contable_ve(p_restaurante uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.contable_accesos a join public.contable_perfiles p on p.id = a.perfil_id
    where p.auth_user_id = auth.uid() and p.activo and a.restaurant_id = p_restaurante)
$$;
-- Para Storage: la primera carpeta de la ruta es el restaurante (texto, sin convertir a uuid)
create or replace function public.contable_ve_texto(p_restaurante text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.contable_accesos a join public.contable_perfiles p on p.id = a.perfil_id
    where p.auth_user_id = auth.uid() and p.activo and a.restaurant_id::text = p_restaurante)
$$;
-- ¿Esa persona comparte algún restaurante conmigo? (para ver al equipo)
create or replace function public.contable_comparte(p_perfil uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.contable_accesos otro
    join public.contable_accesos mio on mio.restaurant_id = otro.restaurant_id
    join public.contable_perfiles yo on yo.id = mio.perfil_id
    where otro.perfil_id = p_perfil and yo.auth_user_id = auth.uid() and yo.activo)
$$;
revoke all on function public.contable_ve(uuid), public.contable_ve_texto(text), public.contable_comparte(uuid) from public, anon;
grant execute on function public.contable_ve(uuid), public.contable_ve_texto(text), public.contable_comparte(uuid) to authenticated;

drop policy if exists contable_accesos_ver on public.contable_accesos;
create policy contable_accesos_ver on public.contable_accesos for select to authenticated
  using ((select public.contable_ve(restaurant_id)));

-- Restaurantes que puedo ver (nombre y logo salen del POS, solo lectura)
create or replace function public.contable_restaurantes()
returns table (id uuid, nombre text, logo_url text)
language sql stable security definer set search_path = public as $$
  select r.id, r.name, r.logo_url from public.restaurants r
  where public.contable_ve(r.id)
  order by r.name
$$;
revoke all on function public.contable_restaurantes() from public, anon;
grant execute on function public.contable_restaurantes() to authenticated;

-- ── restaurant_id en los datos contables ────────────────────────────────────
-- Lo que hubiera antes era de Social (la app nació para Social).
do $$
declare
  t text;
  social uuid := (select id from public.restaurants where slug = 'social' limit 1);
begin
  foreach t in array array['contable_cierres', 'contable_gastos', 'contable_empleados', 'contable_nominas'] loop
    execute format('alter table public.%I add column if not exists restaurant_id uuid', t);
    execute format('update public.%I set restaurant_id = $1 where restaurant_id is null', t) using social;
    execute format('alter table public.%I alter column restaurant_id set not null', t);
    execute format('create index if not exists %I on public.%I (restaurant_id)', t || '_restaurante', t);
    execute format('drop policy if exists %I on public.%I', t || '_miembros', t);
    execute format('drop policy if exists %I on public.%I', t || '_restaurante', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select public.contable_ve(restaurant_id))) with check ((select public.contable_ve(restaurant_id)))', t || '_restaurante', t);
  end loop;
end $$;

-- Un cierre por día y una nómina por quincena, ahora por restaurante
alter table public.contable_cierres drop constraint if exists contable_cierres_fecha_key;
create unique index if not exists contable_cierres_restaurante_fecha on public.contable_cierres (restaurant_id, fecha);
alter table public.contable_nominas drop constraint if exists contable_nominas_desde_key;
create unique index if not exists contable_nominas_restaurante_desde on public.contable_nominas (restaurant_id, desde);

-- ── Equipo: solo se ve a quien comparte algún restaurante ───────────────────
drop policy if exists contable_perfiles_ver on public.contable_perfiles;
create policy contable_perfiles_ver on public.contable_perfiles for select to authenticated
  using (auth_user_id = (select auth.uid()) or (select public.contable_comparte(id)));
drop policy if exists contable_perfiles_editar on public.contable_perfiles;
create policy contable_perfiles_editar on public.contable_perfiles for update to authenticated
  using ((select public.contable_puede_validar()) and (select public.contable_comparte(id)))
  with check ((select public.contable_puede_validar()) and (select public.contable_comparte(id)));

-- ── Archivos: <restaurante>/<carpeta>/<archivo> ─────────────────────────────
drop policy if exists contable_archivos on storage.objects;
create policy contable_archivos on storage.objects for all to authenticated
  using (bucket_id = 'contable' and (select public.contable_ve_texto((storage.foldername(name))[1])))
  with check (bucket_id = 'contable' and (select public.contable_ve_texto((storage.foldername(name))[1])));

-- ── Agregar a alguien al equipo de un restaurante ───────────────────────────
-- Crea la cuenta (o la enlaza si el correo ya existe) y le da acceso al restaurante.
-- Si ya está en el equipo de otro restaurante, solo le suma este. Devuelve 'creada', 'enlazada' o 'agregada'.
drop function if exists public.contable_crear_usuario(text, text, text, text);
create or replace function public.contable_crear_usuario(p_email text, p_nombre text, p_rol text, p_clave text, p_restaurante uuid)
returns text language plpgsql security definer set search_path = public, auth, extensions as $$
declare
  correo text := lower(trim(p_email));
  uid uuid;
  perfil uuid;
  resultado text := 'enlazada';
begin
  if not public.contable_puede_validar() then raise exception 'Solo el administrador o el jefe pueden agregar personas'; end if;
  if not public.contable_ve(p_restaurante) then raise exception 'No tiene acceso a ese restaurante'; end if;
  if p_rol not in ('admin', 'jefe', 'contadora') then raise exception 'Rol no válido'; end if;
  if p_rol = 'admin' and public.contable_rol() <> 'admin' then raise exception 'Solo un administrador puede crear otro administrador'; end if;
  if correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Correo no válido'; end if;
  if length(trim(coalesce(p_nombre, ''))) < 2 then raise exception 'Escribe el nombre'; end if;

  select id into perfil from public.contable_perfiles where email = correo;
  if perfil is not null then
    if exists (select 1 from public.contable_accesos where perfil_id = perfil and restaurant_id = p_restaurante) then
      raise exception 'Esa persona ya está en el equipo de este restaurante';
    end if;
    insert into public.contable_accesos (perfil_id, restaurant_id) values (perfil, p_restaurante);
    return 'agregada';
  end if;

  select id into uid from auth.users where lower(email) = correo limit 1;
  if uid is null then
    if length(coalesce(p_clave, '')) < 8 then raise exception 'La clave temporal debe tener al menos 8 caracteres'; end if;
    uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', correo,
      crypt(p_clave, gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('nombre', trim(p_nombre)), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', correo, 'email_verified', true),
      'email', now(), now(), now());
    resultado := 'creada';
  end if;

  insert into public.contable_perfiles (auth_user_id, email, nombre, rol, cambiar_clave)
  values (uid, correo, trim(p_nombre), p_rol, resultado = 'creada') returning id into perfil;
  insert into public.contable_accesos (perfil_id, restaurant_id) values (perfil, p_restaurante);
  return resultado;
end;
$$;
revoke all on function public.contable_crear_usuario(text, text, text, text, uuid) from public, anon;
grant execute on function public.contable_crear_usuario(text, text, text, text, uuid) to authenticated;

-- ── Cierres de caja del POS (solo lectura) ──────────────────────────────────
-- Una fila por caja abierta en el rango (por la fecha en que se abrió, hora de Colombia).
-- Ventas = pagos no anulados entre la apertura y el cierre; las propinas van aparte (no son venta).
create or replace function public.contable_cierres_pos(p_restaurante uuid, p_desde date, p_hasta date)
returns table (
  id uuid, fecha date, abierta timestamptz, cerrada timestamptz, estado text,
  efectivo numeric, transferencia numeric, propinas numeric, pagos bigint,
  base numeric, entradas numeric, salidas numeric,
  caja_esperada numeric, caja_contada numeric, notas text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.contable_ve(p_restaurante) then raise exception 'No tiene acceso a ese restaurante'; end if;
  return query
  select c.id, (c.opened_at at time zone 'America/Bogota')::date, c.opened_at, c.closed_at, c.status,
    coalesce(p.efectivo, 0), coalesce(p.transferencia, 0), coalesce(p.propinas, 0), coalesce(p.pagos, 0),
    coalesce(c.opening_amount, 0), coalesce(m.entradas, 0), coalesce(m.salidas, 0),
    c.expected_amount, c.closing_amount, c.notes
  from public.cash_registers c
  left join lateral (
    select sum(x.cash)::numeric efectivo, sum(x.transfer)::numeric transferencia,
      sum(coalesce(x.tip_cash, 0) + coalesce(x.tip_transfer, 0))::numeric propinas, count(*) pagos
    from public.payments x
    where x.restaurant_id = c.restaurant_id and not coalesce(x.voided, false)
      and x.created_at >= c.opened_at and x.created_at <= coalesce(c.closed_at, now())
  ) p on true
  left join lateral (
    select sum(amount) filter (where type = 'income') entradas, sum(amount) filter (where type = 'expense') salidas
    from public.cash_movements where register_id = c.id
  ) m on true
  where c.restaurant_id = p_restaurante
    and (c.opened_at at time zone 'America/Bogota')::date between p_desde and p_hasta
  order by c.opened_at desc;
end;
$$;
revoke all on function public.contable_cierres_pos(uuid, date, date) from public, anon;
grant execute on function public.contable_cierres_pos(uuid, date, date) to authenticated;

-- ── Accesos iniciales ───────────────────────────────────────────────────────
-- Los perfiles que ya existían quedan con Social; los admin también con Benditas Papas.
insert into public.contable_accesos (perfil_id, restaurant_id)
select p.id, r.id from public.contable_perfiles p join public.restaurants r on r.slug = 'social'
on conflict do nothing;
insert into public.contable_accesos (perfil_id, restaurant_id)
select p.id, r.id from public.contable_perfiles p join public.restaurants r on r.slug = 'benditas-papas'
where p.rol = 'admin'
on conflict do nothing;
