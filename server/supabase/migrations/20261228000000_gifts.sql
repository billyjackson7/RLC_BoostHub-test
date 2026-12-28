-- Codes for special decals (docs/DECAL-CODES.md). Everything lies in a schema of its own that no API shows; the only
-- ways in are the functions at the end, and only the Edge Function's secret key may call them.
--
-- What is kept of a player: the SHA-256 of a random public key their BoostHub made. No name, no address, no IP, and of
-- the time only the day a code was used.

create schema if not exists gifts;
revoke all on schema gifts from public, anon, authenticated;

-- one special decal: where its sealed package lies, and the key that opens it
create table gifts.gifts (
  id text primary key check (id ~ '^[a-f0-9]{16}$'),
  file text not null check (file ~ '^[a-f0-9-]{16,60}\.bhg$'),
  size integer not null check (size > 0),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  key text not null
);

-- a code, as its hash: the code itself is only with the owner and the one who got it
create table gifts.codes (
  hash text primary key check (hash ~ '^[a-f0-9]{64}$'),
  gift text not null references gifts.gifts (id),
  label text not null default '' check (length(label) <= 60),
  made date not null default current_date,
  ends date,
  off boolean not null default false,
  used_by text check (used_by ~ '^[a-f0-9]{64}$'),
  used_on date,
  fetched integer not null default 0
);
create index codes_gift on gifts.codes (gift);
-- an account owns a decal once, whatever codes it has
create unique index codes_owner on gifts.codes (used_by, gift) where used_by is not null and not off;

-- wrong tries, for ten minutes; '*' counts everybody's, for one
create table gifts.tries (
  account text primary key,
  wrong integer not null,
  since timestamptz not null default now()
);

alter table gifts.gifts enable row level security;
alter table gifts.codes enable row level security;
alter table gifts.tries enable row level security;
-- no policies: nobody reaches a row but through the functions below
revoke all on all tables in schema gifts from public, anon, authenticated;

-- { ok, fresh, gift } | { ok: true, spare: true, gift } (has it already, the code stays good) | { ok: false, why, wait }
create function public.gifts_redeem(p_hash text, p_account text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t gifts.tries;
  c gifts.codes;
  v_all integer;
begin
  select * into t from gifts.tries where account = p_account and since > now() - interval '10 minutes';
  if found and t.wrong >= 5 then
    return jsonb_build_object('ok', false, 'why', 'slow', 'wait', ceil(extract(epoch from t.since + interval '10 minutes' - now())));
  end if;

  begin
    -- one statement takes the code: of two at the same moment the second waits for the first and then finds it used
    update gifts.codes set used_by = p_account, used_on = current_date
      where hash = p_hash and used_by is null and not off and (ends is null or ends >= current_date)
      returning * into c;
    if found then
      return jsonb_build_object('ok', true, 'fresh', true, 'gift', c.gift);
    end if;
  exception when unique_violation then
    select * into c from gifts.codes where hash = p_hash;
    return jsonb_build_object('ok', true, 'spare', true, 'gift', c.gift);
  end;

  select * into c from gifts.codes where hash = p_hash;
  if found then
    if c.off then return jsonb_build_object('ok', false, 'why', 'off'); end if;
    -- the answer got lost on the way, and they try again: it is theirs
    if c.used_by = p_account then return jsonb_build_object('ok', true, 'fresh', false, 'gift', c.gift); end if;
    if c.used_by is not null then return jsonb_build_object('ok', false, 'why', 'used'); end if;
    return jsonb_build_object('ok', false, 'why', 'ended');
  end if;

  insert into gifts.tries as x (account, wrong) values ('*', 1)
    on conflict (account) do update set
      wrong = case when x.since > now() - interval '1 minute' then x.wrong + 1 else 1 end,
      since = case when x.since > now() - interval '1 minute' then x.since else now() end
    returning wrong into v_all;
  -- somebody floods it: nothing more is written down for them
  if v_all > 200 then return jsonb_build_object('ok', false, 'why', 'slow', 'wait', 60); end if;
  delete from gifts.tries where since < now() - interval '1 day';
  insert into gifts.tries as x (account, wrong) values (p_account, 1)
    on conflict (account) do update set
      wrong = case when x.since > now() - interval '10 minutes' then x.wrong + 1 else 1 end,
      since = case when x.since > now() - interval '10 minutes' then x.since else now() end;
  return jsonb_build_object('ok', false, 'why', 'wrong');
end $$;

-- what an account owns, with all it needs to fetch and open it; p_gift: only this one
create function public.gifts_mine(p_account text, p_gift text default null) returns jsonb
language sql security definer set search_path = '' as $$
  with mine as (
    update gifts.codes set fetched = fetched + 1
      where used_by = p_account and not off and (p_gift is null or gift = p_gift) returning gift)
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'file', g.file, 'size', g.size, 'sha256', g.sha256, 'key', g.key) order by g.id), '[]'::jsonb)
    from gifts.gifts g where g.id in (select gift from mine)
$$;

-- the owner's side (scripts/decal-codes.js)
create function public.gifts_put(p_id text, p_file text, p_size integer, p_sha256 text, p_key text) returns jsonb
language sql security definer set search_path = '' as $$
  insert into gifts.gifts (id, file, size, sha256, key) values (p_id, p_file, p_size, p_sha256, p_key)
    on conflict (id) do update set file = excluded.file, size = excluded.size, sha256 = excluded.sha256, key = excluded.key
    returning jsonb_build_object('id', id)
$$;

create function public.gifts_add(p_gift text, p_label text, p_ends date, p_hashes text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not exists (select 1 from gifts.gifts where id = p_gift) then return jsonb_build_object('ok', false, 'why', 'gift'); end if;
  insert into gifts.codes (hash, gift, label, ends) select h, p_gift, p_label, p_ends from unnest(p_hashes) h on conflict (hash) do nothing;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'added', n);
end $$;

create function public.gifts_switch(p_hashes text[], p_off boolean) returns jsonb
language sql security definer set search_path = '' as $$
  with x as (update gifts.codes set off = p_off where hash = any (p_hashes) returning 1)
  select jsonb_build_object('changed', (select count(*) from x))
$$;

create function public.gifts_list() returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'gifts', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'size', size, 'sha256', sha256) order by id), '[]'::jsonb) from gifts.gifts),
    'codes', (select coalesce(jsonb_agg(jsonb_build_object('hash', hash, 'gift', gift, 'label', label, 'made', made, 'ends', ends, 'off', off, 'used', used_by is not null, 'used_on', used_on, 'fetched', fetched) order by made, hash), '[]'::jsonb) from gifts.codes))
$$;

-- "are you there": a real question to the database, so a free project counts it as use
create function public.gifts_ping() returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('gifts', (select count(*) from gifts.gifts))
$$;

revoke execute on function public.gifts_redeem(text, text), public.gifts_mine(text, text), public.gifts_put(text, text, integer, text, text),
  public.gifts_add(text, text, date, text[]), public.gifts_switch(text[], boolean), public.gifts_list(), public.gifts_ping() from public, anon, authenticated;
grant execute on function public.gifts_redeem(text, text), public.gifts_mine(text, text), public.gifts_put(text, text, integer, text, text),
  public.gifts_add(text, text, date, text[]), public.gifts_switch(text[], boolean), public.gifts_list(), public.gifts_ping() to service_role;

-- where the sealed packages lie: private, reached only with a link the function signs for ten minutes
insert into storage.buckets (id, name, public, file_size_limit) values ('gifts', 'gifts', false, 52428800) on conflict (id) do nothing;
