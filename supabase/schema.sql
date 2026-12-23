create table if not exists public.online_rooms (
  room_code text primary key check (room_code ~ '^[A-Z0-9]{6}$'),
  host_id uuid not null references auth.users (id) on delete cascade,
  guest_id uuid references auth.users (id) on delete set null,
  host_faction text not null,
  guest_faction text,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'finished')),
  game_state jsonb not null,
  orders jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  check (guest_faction is null or guest_faction <> host_faction)
);

alter table public.online_rooms enable row level security;

drop policy if exists "Room members can read their room" on public.online_rooms;
create policy "Room members can read their room"
  on public.online_rooms for select to authenticated
  using (auth.uid() = host_id or auth.uid() = guest_id);

revoke all on public.online_rooms from anon, authenticated;
grant select on public.online_rooms to authenticated;

create or replace function public.create_online_room(
  p_room_code text,
  p_host_faction text,
  p_game_state jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.online_rooms;
begin
  if auth.uid() is null then
    raise exception '匿名ログインが必要です。';
  end if;
  if p_room_code is null or p_room_code !~ '^[A-Z0-9]{6}$' or p_host_faction is null or
     jsonb_typeof(p_game_state) is distinct from 'object' or
     jsonb_typeof(p_game_state->'turn') is distinct from 'number' or
     jsonb_typeof(p_game_state->'factions') is distinct from 'array' then
    raise exception '部屋の作成情報が正しくありません。';
  end if;
  if not exists (
    select 1
    from pg_catalog.jsonb_array_elements(p_game_state->'factions') as faction(value)
    where faction.value->>'id' = p_host_faction
  ) then
    raise exception 'ホスト勢力がゲーム状態にありません。';
  end if;

  insert into public.online_rooms (
    room_code, host_id, host_faction, game_state
  ) values (
    p_room_code, auth.uid(), p_host_faction, p_game_state
  )
  returning * into v_room;

  return to_jsonb(v_room);
end;
$$;

create or replace function public.join_online_room(
  p_room_code text,
  p_guest_faction text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.online_rooms;
begin
  if auth.uid() is null then
    raise exception '匿名ログインが必要です。';
  end if;

  select * into v_room
  from public.online_rooms
  where room_code = upper(p_room_code)
  for update;

  if not found or v_room.status <> 'waiting' then
    raise exception '参加できる部屋が見つかりません。';
  end if;
  if v_room.host_id = auth.uid() then
    raise exception '作成者は自分の部屋には参加できません。';
  end if;
  if p_guest_faction is null or p_guest_faction = v_room.host_faction then
    raise exception '相手とは別の勢力を選んでください。';
  end if;
  if not exists (
    select 1
    from pg_catalog.jsonb_array_elements(v_room.game_state->'factions') as faction(value)
    where faction.value->>'id' = p_guest_faction
  ) then
    raise exception '選択した勢力はこのゲームで使用できません。';
  end if;

  update public.online_rooms
  set guest_id = auth.uid(),
      guest_faction = p_guest_faction,
      status = 'playing',
      updated_at = now()
  where room_code = v_room.room_code
  returning * into v_room;

  return to_jsonb(v_room);
end;
$$;

create or replace function public.submit_online_order(
  p_room_code text,
  p_faction_id text,
  p_turn integer,
  p_order jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.online_rooms;
  v_order_key_count integer;
begin
  if auth.uid() is null then
    raise exception '匿名ログインが必要です。';
  end if;
  select * into v_room
  from public.online_rooms
  where room_code = upper(p_room_code)
  for update;

  if not found or (v_room.host_id <> auth.uid() and v_room.guest_id <> auth.uid()) then
    raise exception '部屋が見つからないか、参加権限がありません。';
  end if;
  if v_room.status <> 'playing' or p_turn <> (v_room.game_state->>'turn')::integer then
    raise exception 'このターンには行動を送信できません。';
  end if;
  if (auth.uid() = v_room.host_id and p_faction_id <> v_room.host_faction) or
     (auth.uid() = v_room.guest_id and p_faction_id <> v_room.guest_faction) then
    raise exception '選択した勢力を操作する権限がありません。';
  end if;
  if jsonb_typeof(p_order) <> 'object' or p_order->>'type' is null or
     p_order->>'type' not in ('domestic', 'diplomacy', 'invasion', 'wait') then
    raise exception '行動の形式が正しくありません。';
  end if;
  select count(*) into v_order_key_count
  from pg_catalog.jsonb_object_keys(p_order);

  if v_order_key_count > 3 or
     (p_order->>'type' = 'domestic' and (
       p_order->>'actionId' is null or
       p_order->>'actionId' not in (
         'economy', 'military', 'welfare', 'commerce', 'industry',
         'education', 'infrastructure', 'taxCut'
       )
     )) or
     (p_order->>'type' = 'diplomacy' and (
       p_order->>'targetId' is null or
       p_order->>'actionId' is null or
       p_order->>'actionId' not in (
         'friendship', 'alliance', 'nonAggression',
         'breakAlliance', 'breakNonAggression', 'declareWar'
       )
     )) or
     (p_order->>'type' = 'invasion' and (
       p_order->>'territoryId' is null or
       not (v_room.game_state->'territoryOwners' ? (p_order->>'territoryId'))
     )) or
     (p_order->>'type' = 'wait' and v_order_key_count <> 1) then
    raise exception '行動の内容が正しくありません。';
  end if;
  if v_room.orders ? p_faction_id then
    raise exception 'このターンの行動は送信済みです。';
  end if;

  update public.online_rooms
  set orders = orders || jsonb_build_object(p_faction_id, p_order),
      updated_at = now()
  where room_code = v_room.room_code
  returning * into v_room;

  return to_jsonb(v_room);
end;
$$;

create or replace function public.publish_online_turn(
  p_room_code text,
  p_expected_turn integer,
  p_game_state jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.online_rooms;
begin
  if auth.uid() is null then
    raise exception '匿名ログインが必要です。';
  end if;
  select * into v_room
  from public.online_rooms
  where room_code = upper(p_room_code)
  for update;

  if not found or (v_room.host_id <> auth.uid() and v_room.guest_id <> auth.uid()) then
    raise exception '部屋が見つからないか、参加権限がありません。';
  end if;
  if v_room.status <> 'playing' or
     (v_room.game_state->>'turn')::integer <> p_expected_turn or
     jsonb_typeof(p_game_state) is distinct from 'object' or
     jsonb_typeof(p_game_state->'turn') is distinct from 'number' or
     jsonb_typeof(p_game_state->'factions') is distinct from 'array' or
     (p_game_state->>'turn')::integer <> p_expected_turn + 1 then
    raise exception 'ターンが更新済みか、ゲーム状態が正しくありません。';
  end if;
  if not (v_room.orders ? v_room.host_faction) or
     not (v_room.orders ? v_room.guest_faction) then
    raise exception '両方の行動がそろっていません。';
  end if;
  update public.online_rooms
  set game_state = p_game_state,
      orders = '{}'::jsonb,
      status = case
        when p_game_state->>'gameStatus' in ('victory', 'defeat') then 'finished'
        else 'playing'
      end,
      updated_at = now()
  where room_code = v_room.room_code
  returning * into v_room;

  return to_jsonb(v_room);
end;
$$;

revoke all on function public.create_online_room(text, text, jsonb) from public, anon;
revoke all on function public.join_online_room(text, text) from public, anon;
revoke all on function public.submit_online_order(text, text, integer, jsonb) from public, anon;
revoke all on function public.publish_online_turn(text, integer, jsonb) from public, anon;
grant execute on function public.create_online_room(text, text, jsonb) to authenticated;
grant execute on function public.join_online_room(text, text) to authenticated;
grant execute on function public.submit_online_order(text, text, integer, jsonb) to authenticated;
grant execute on function public.publish_online_turn(text, integer, jsonb) to authenticated;
