-- Our Discord bot runs the codes (docs/CODES-BOT.md): it leafs through what there is, with pictures, makes codes when somebody
-- needs them (one player, a number of players, everybody, with or without a time limit), and knows which are out there.
-- What was used up goes: after 45 days the code is deleted, and who has the decal through it stands in gifts.owned.
--
-- It takes the place of the bot's part in 20261231120000_gifts_bot.sql, which was never live. No code or decal is changed.

-- uses: null is "as many as like". until: to the minute, where ends is a day
alter table gifts.codes alter column uses drop not null;
alter table gifts.codes
  add column until timestamptz,
  add column bot boolean not null default false,
  add column at timestamptz, -- when the bot made it
  add column shown text check (shown ~ '^BHD(-[2-9A-HJKMNP-Z]{4}){5}$'), -- only of a code for more than one: it is posted in public anyway
  add column tail text check (length(tail) = 4),
  add column note text not null default '' check (length(note) <= 80),
  add column by_id text check (length(by_id) <= 25),
  add column by_name text check (length(by_name) <= 40),
  add constraint codes_shown_open check (shown is null or uses is distinct from 1);
create index codes_bot on gifts.codes (made) where bot;

-- kinds are not written down here, so a new one (goal explosions) needs no change
alter table gifts.names drop constraint names_kind_check;
alter table gifts.names
  add constraint names_kind_check check (kind ~ '^[a-z]{3,20}$'),
  add column about text not null default '' check (length(about) <= 200),
  add column cars text[] not null default '{}',
  add column everybody boolean not null default false,
  add column picture text check (picture ~ '^[a-f0-9]{16}-[a-f0-9]{12}\.(jpg|png|webp)$');

-- what somebody has through codes that are gone; n: how many of them
create table gifts.owned (
  account text not null check (account ~ '^[a-f0-9]{64}$'),
  gift text not null references gifts.gifts (id),
  n integer not null check (n > 0),
  primary key (account, gift)
);
-- the SHA-256 of the owner's word and of the bot's, for a server without the secrets GIFTS_ADMIN and GIFTS_BOT
create table gifts.words (
  who text primary key check (who in ('admin', 'bot')),
  hash text not null check (hash ~ '^[a-f0-9]{64}$')
);
alter table gifts.owned enable row level security;
alter table gifts.words enable row level security;
revoke all on gifts.owned, gifts.words from public, anon, authenticated;

create function public.gifts_word(p_who text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb((select hash from gifts.words where who = p_who))
$$;

-- off, used (every place is taken), ended or free; n: how many used it
create function gifts.is_what(c gifts.codes, n bigint) returns text
language sql stable set search_path = '' as $$
  select case when c.off then 'off' when n >= c.uses then 'used' when c.ends < current_date or c.until <= now() then 'ended' else 'free' end
$$;

-- a code as the bot sees it
create function gifts.as_row(c gifts.codes) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('hash', c.hash, 'code', c.shown, 'end', c.tail, 'item', c.gift, 'name', coalesce(n.name, c.gift),
      'players', coalesce(to_jsonb(c.uses), '"unlimited"'::jsonb), 'taken', u.n, 'used_on', u.last, 'made', c.made,
      'until', coalesce(c.until, (c.ends + 1)::timestamp at time zone 'UTC'), 'note', c.note,
      'by', case when c.by_id is null then null else jsonb_build_object('id', c.by_id, 'name', c.by_name) end, 'is', gifts.is_what(c, u.n))
  from (select count(*) as n, max(used_on) as last from gifts.uses where hash = c.hash) u left join gifts.names n on n.gift = c.gift
$$;

-- what is used up or over for 45 days goes. What was switched off stays: it was taken back, nobody shall have it through gifts.owned
create function gifts.tidy() returns integer
language plpgsql set search_path = '' as $$
declare gone text[];
begin
  select array_agg(x.hash) into gone from (
    select c.hash from gifts.codes c
      where not c.off and (c.ends < current_date - 45 or c.until < now() - interval '45 days'
        or ((select count(*) from gifts.uses u where u.hash = c.hash) >= c.uses and (select max(used_on) from gifts.uses u where u.hash = c.hash) < current_date - 45))
      limit 500 for update skip locked) x;
  if gone is null then return 0; end if;
  insert into gifts.owned as o (account, gift, n)
    select u.account, c.gift, count(*) from gifts.uses u join gifts.codes c on c.hash = u.hash where u.hash = any (gone) group by u.account, c.gift
    on conflict (account, gift) do update set n = o.n + excluded.n;
  delete from gifts.uses where hash = any (gone);
  delete from gifts.codes where hash = any (gone);
  return cardinality(gone);
end $$;

-- as before, and: a code without a number of places, one that ends at a time, and what somebody has through a code that is gone
create or replace function public.gifts_redeem(p_hash text, p_account text, p_again text[] default '{}') returns jsonb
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

  -- one question at a time for an account, and then for a code: always in this order
  perform pg_advisory_xact_lock(hashtextextended(p_account, 0));
  select * into c from gifts.codes where hash = p_hash for update;
  if found then
    if c.off then return jsonb_build_object('ok', false, 'why', 'off'); end if;
    -- the answer got lost on the way, and they try again: it is theirs, and it does not count again
    if exists (select 1 from gifts.uses u where u.hash = p_hash and u.account = p_account) then
      return jsonb_build_object('ok', true, 'fresh', false, 'gift', c.gift);
    end if;
    if (select count(*) from gifts.uses u where u.hash = p_hash) >= c.uses then
      return jsonb_build_object('ok', false, 'why', case when c.uses = 1 then 'used' else 'full' end);
    end if;
    if c.ends < current_date or c.until <= now() then return jsonb_build_object('ok', false, 'why', 'ended'); end if;
    if not (c.gift = any (coalesce(p_again, '{}')))
      and (exists (select 1 from gifts.uses u join gifts.codes x on x.hash = u.hash where u.account = p_account and x.gift = c.gift and not x.off)
        or exists (select 1 from gifts.owned o where o.account = p_account and o.gift = c.gift)) then
      return jsonb_build_object('ok', true, 'spare', true, 'gift', c.gift);
    end if;
    insert into gifts.uses (hash, account) values (p_hash, p_account);
    return jsonb_build_object('ok', true, 'fresh', true, 'gift', c.gift);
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

create or replace function public.gifts_mine(p_account text, p_gift text default null) returns jsonb
language sql security definer set search_path = '' as $$
  with mine as (
    update gifts.uses u set fetched = u.fetched + 1 from gifts.codes c
      where c.hash = u.hash and u.account = p_account and not c.off and (p_gift is null or c.gift = p_gift) returning c.gift),
  counted as (
    select gift, sum(n) as n from (
      select gift, 1 as n from mine
      union all select gift, n from gifts.owned where account = p_account and (p_gift is null or gift = p_gift)) x group by gift)
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'file', g.file, 'size', g.size, 'sha256', g.sha256, 'key', g.key, 'n', m.n) order by g.id), '[]'::jsonb)
    from gifts.gifts g join counted m on m.gift = g.id
$$;

create or replace function public.gifts_list() returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'gifts', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'size', size, 'sha256', sha256) order by id), '[]'::jsonb) from gifts.gifts),
    'codes', (select coalesce(jsonb_agg(jsonb_build_object('hash', c.hash, 'gift', c.gift, 'label', c.label, 'made', c.made, 'ends', c.ends, 'off', c.off, 'uses', c.uses, 'taken', u.n, 'used', coalesce(u.n >= c.uses, false), 'used_on', u.last, 'fetched', u.most) order by c.made, c.hash), '[]'::jsonb)
      from gifts.codes c cross join lateral (select count(*) as n, max(used_on) as last, coalesce(max(fetched), 0) as most from gifts.uses where hash = c.hash) u))
$$;

create or replace function public.gifts_name(p_list jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  with x as (
    insert into gifts.names (gift, name, kind, about, cars, everybody, picture)
      select g.id, e->>'name', coalesce(e->>'kind', 'design'), coalesce(e->>'about', ''),
          coalesce(array(select jsonb_array_elements_text(e->'cars')), '{}'), coalesce((e->>'everybody')::boolean, false), e->>'picture'
        from jsonb_array_elements(p_list) e join gifts.gifts g on g.id = e->>'id'
      on conflict (gift) do update set name = excluded.name, kind = excluded.kind, about = excluded.about, cars = excluded.cars,
        everybody = excluded.everybody, picture = coalesce(excluded.picture, gifts.names.picture) returning 1)
  select jsonb_build_object('named', (select count(*) from x))
$$;

-- how many codes the bot can still make today: for one player, and open ones
create function gifts.left_today(p_one integer, p_open integer) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('one', greatest(0, p_one - count(*) filter (where uses = 1)), 'open', greatest(0, p_open - count(*) filter (where uses is distinct from 1)))
    from gifts.codes where bot and made = current_date
$$;

-- mb: what this month's codes made players download
create function public.gifts_catalog(p_one integer, p_open integer) returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('left', gifts.left_today(p_one, p_open),
    'mb', (select coalesce(ceil(sum(g.size::bigint * greatest(1, u.fetched)) / 1000000.0), 0) from gifts.uses u join gifts.codes c on c.hash = u.hash join gifts.gifts g on g.id = c.gift
      where u.used_on >= date_trunc('month', current_date)),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'kind', coalesce(n.kind, 'design'), 'name', coalesce(n.name, g.id), 'about', coalesce(n.about, ''),
        'cars', to_jsonb(coalesce(n.cars, '{}')), 'everybody', coalesce(n.everybody, false), 'picture', n.picture, 'size', g.size,
        'players', s.players + (select coalesce(sum(o.n), 0) from gifts.owned o where o.gift = g.id), 'free', s.free, 'many', s.many) order by lower(coalesce(n.name, g.id))), '[]'::jsonb)
      from gifts.gifts g left join gifts.names n on n.gift = g.id cross join lateral (
        select coalesce(sum(x.n), 0) as players, count(*) filter (where x.what = 'free' and x.uses = 1) as free, count(*) filter (where x.what = 'free' and x.uses is distinct from 1) as many
          from (select c.uses, u.n, gifts.is_what(c, u.n) as what from gifts.codes c
            cross join lateral (select count(*) as n from gifts.uses where hash = c.hash) u where c.gift = g.id) x) s))
$$;

create function public.gifts_picture(p_gift text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb((select picture from gifts.names where gift = p_gift))
$$;

-- p_codes: [{ hash, tail, shown }]. The bot's word lies on another PC than ours: whoever stole it makes no more than this a day.
-- One question at a time, so two at once cannot both take the last ones
create function public.gifts_bot_make(p_gift text, p_codes jsonb, p_uses integer, p_until timestamptz, p_note text, p_by text, p_by_name text, p_one integer, p_open integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_left jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('gifts_bot_make', 0));
  select coalesce(n.name, g.id) into v_name from gifts.gifts g left join gifts.names n on n.gift = g.id where g.id = p_gift;
  if not found then return jsonb_build_object('ok', false, 'why', 'item'); end if;
  v_left := gifts.left_today(p_one, p_open);
  if jsonb_array_length(p_codes) > (v_left->>(case when p_uses = 1 then 'one' else 'open' end))::integer then
    return jsonb_build_object('ok', false, 'why', 'enough', 'left', v_left);
  end if;
  insert into gifts.codes (hash, gift, label, uses, until, bot, at, shown, tail, note, by_id, by_name)
    select e->>'hash', p_gift, 'neve', p_uses, p_until, true, now(), case when p_uses = 1 then null else e->>'shown' end, e->>'tail', p_note, p_by, p_by_name from jsonb_array_elements(p_codes) e;
  perform gifts.tidy();
  return jsonb_build_object('ok', true, 'item', jsonb_build_object('id', p_gift, 'name', v_name), 'left', gifts.left_today(p_one, p_open));
end $$;

create function public.gifts_bot_list(p_live boolean, p_gift text, p_by text, p_max integer) returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(r.j order by r.at desc, r.hash), '[]'::jsonb) from (
    select x.at, x.hash, x.j from (select c.at, c.hash, gifts.as_row(c) as j from gifts.codes c
      where c.bot and (p_gift is null or c.gift = p_gift) and (p_by is null or c.by_id = p_by)) x
      where not p_live or x.j->>'is' = 'free' order by x.at desc, x.hash limit p_max) r
$$;

drop function public.gifts_look(text[]);
create function public.gifts_look(p_hashes text[]) returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(gifts.as_row(c)), '[]'::jsonb) from gifts.codes c where c.hash = any (p_hashes)
$$;

drop function public.gifts_stock();
drop function public.gifts_bot_add(text, text[], integer);

revoke execute on function gifts.is_what(gifts.codes, bigint), gifts.as_row(gifts.codes), gifts.tidy(), gifts.left_today(integer, integer),
  public.gifts_word(text), public.gifts_catalog(integer, integer), public.gifts_picture(text), public.gifts_look(text[]), public.gifts_bot_list(boolean, text, text, integer),
  public.gifts_bot_make(text, jsonb, integer, timestamptz, text, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.gifts_word(text), public.gifts_catalog(integer, integer), public.gifts_picture(text), public.gifts_look(text[]),
  public.gifts_bot_list(boolean, text, text, integer), public.gifts_bot_make(text, jsonb, integer, timestamptz, text, text, text, integer, integer) to service_role;
