-- Casas partilhadas. Cada pessoa só vê a casa a que pertence.
-- Toda a escrita passa por funções: não há INSERT/UPDATE/DELETE direto nas tabelas.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  -- Por agora uma casa por pessoa. Para permitir várias, trocar esta unicidade.
  user_id uuid not null unique references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table public.household_state (
  household_id uuid primary key references public.households(id) on delete cascade,
  revision bigint not null check (revision > 0),
  snapshot jsonb not null,
  updated_at timestamptz not null default now()
);

create table private.household_invites (
  code_hash bytea primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  expires_at timestamptz not null
);
create index on private.household_invites (household_id);

create function private.my_household() returns uuid
language sql stable security definer set search_path = ''
as $$ select household_id from public.household_members where user_id = (select auth.uid()) $$;
revoke all on function private.my_household() from public;
grant execute on function private.my_household() to authenticated;

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_state enable row level security;
alter table private.household_invites enable row level security;

create policy "ver a minha casa" on public.households for select to authenticated
  using (id = (select private.my_household()));
create policy "ver quem partilha a minha casa" on public.household_members for select to authenticated
  using (household_id = (select private.my_household()));
create policy "ver o estoque da minha casa" on public.household_state for select to authenticated
  using (household_id = (select private.my_household()));

revoke all on public.households, public.household_members, public.household_state from anon, authenticated;
grant select on public.households, public.household_members, public.household_state to authenticated;

create function public.create_household(p_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_id uuid;
begin
  if v_user is null then raise exception 'sessao necessaria' using errcode = '42501'; end if;
  insert into public.households(name) values (btrim(p_name)) returning id into v_id;
  insert into public.household_members(household_id, user_id) values (v_id, v_user);
  return v_id;
end $$;

-- Grava só se a revisão ainda for a última. Devolve a nova revisão, ou null se outro aparelho gravou antes.
create function public.save_state(p_household uuid, p_revision bigint, p_snapshot jsonb) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_revision bigint;
begin
  if p_household is null or p_household is distinct from private.my_household() then
    raise exception 'sem acesso a esta casa' using errcode = '42501';
  end if;
  if octet_length(p_snapshot::text) > 1200000 then
    raise exception 'limite de dados excedido' using errcode = '54000';
  end if;
  if p_revision is null or p_revision < 0 or jsonb_typeof(p_snapshot) is distinct from 'object'
     or jsonb_typeof(p_snapshot->'items') is distinct from 'array'
     or jsonb_typeof(p_snapshot->'recipes') is distinct from 'array'
     or jsonb_typeof(p_snapshot->'meals') is distinct from 'array'
     or jsonb_typeof(p_snapshot->'stores') is distinct from 'array' then
    raise exception 'dados invalidos' using errcode = '22023';
  end if;
  if p_revision = 0 then
    insert into public.household_state(household_id, revision, snapshot) values (p_household, 1, p_snapshot)
    on conflict (household_id) do nothing returning revision into v_revision;
  else
    update public.household_state set revision = revision + 1, snapshot = p_snapshot, updated_at = now()
    where household_id = p_household and revision = p_revision returning revision into v_revision;
  end if;
  return v_revision;
end $$;

-- Código de uso único, válido 48 horas. Só o resumo criptográfico fica guardado.
create function public.create_invite() returns text
language plpgsql security definer set search_path = ''
as $$
declare v_house uuid := private.my_household(); v_code text;
begin
  if v_house is null then raise exception 'sem casa' using errcode = '42501'; end if;
  delete from private.household_invites where household_id = v_house or expires_at < now();
  v_code := upper(left(replace(gen_random_uuid()::text, '-', ''), 12));
  insert into private.household_invites values (sha256(convert_to(v_code, 'UTF8')), v_house, now() + interval '48 hours');
  return substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4) || '-' || substr(v_code, 9, 4);
end $$;

create function public.join_household(p_code text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_house uuid;
begin
  if v_user is null then raise exception 'sessao necessaria' using errcode = '42501'; end if;
  if private.my_household() is not null then raise exception 'ja pertence a uma casa' using errcode = '23505'; end if;
  delete from private.household_invites
  where code_hash = sha256(convert_to(regexp_replace(upper(coalesce(p_code, '')), '[^0-9A-F]', '', 'g'), 'UTF8')) and expires_at > now()
  returning household_id into v_house;
  if v_house is null then raise exception 'convite invalido' using errcode = '22023'; end if;
  insert into public.household_members(household_id, user_id) values (v_house, v_user);
  return v_house;
end $$;

-- Quando sai a última pessoa, a casa e os dados são apagados.
create function public.leave_household() returns void
language plpgsql security definer set search_path = ''
as $$
declare v_house uuid := private.my_household();
begin
  if v_house is null then return; end if;
  perform 1 from public.households where id = v_house for update;
  delete from public.household_members where user_id = auth.uid();
  delete from public.households h where h.id = v_house
    and not exists (select 1 from public.household_members m where m.household_id = h.id);
end $$;

-- Exigência das lojas: apagar a conta dentro da própria app.
create function public.delete_account() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'sessao necessaria' using errcode = '42501'; end if;
  perform public.leave_household();
  delete from auth.users where id = auth.uid();
end $$;

do $$
declare f text;
begin
  foreach f in array array['create_household(text)', 'save_state(uuid, bigint, jsonb)', 'create_invite()', 'join_household(text)', 'leave_household()', 'delete_account()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
