-- A code can be for more than one player (codes.uses): each account takes one of its places, once. Who used it moves
-- from the code's own row into gifts.uses. Still nothing of a player but the hash of a random key, and the day.

alter table gifts.codes add column uses integer not null default 1 check (uses between 1 and 100000);

create table gifts.uses (
  hash text not null references gifts.codes (hash),
  account text not null check (account ~ '^[a-f0-9]{64}$'),
  used_on date not null default current_date,
  fetched integer not null default 0,
  primary key (hash, account)
);
create index uses_account on gifts.uses (account);
alter table gifts.uses enable row level security;
revoke all on gifts.uses from public, anon, authenticated;

insert into gifts.uses (hash, account, used_on, fetched) select hash, used_by, coalesce(used_on, current_date), fetched from gifts.codes where used_by is not null;
drop index gifts.codes_owner;
alter table gifts.codes drop column used_by, drop column used_on, drop column fetched;

-- { ok, fresh, gift } | { ok: true, spare: true, gift } (has the decal already, no place is taken) | { ok: false, why, wait }
-- why: used (a code for one), full (a code for many, every place is taken), off, ended, wrong, slow
create or replace function public.gifts_redeem(p_hash text, p_account text) returns jsonb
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
    -- the answer got lost on the way, and they try again: it is theirs
    if exists (select 1 from gifts.uses u where u.hash = p_hash and u.account = p_account) then
      return jsonb_build_object('ok', true, 'fresh', false, 'gift', c.gift);
    end if;
    if (select count(*) from gifts.uses u where u.hash = p_hash) >= c.uses then
      return jsonb_build_object('ok', false, 'why', case when c.uses = 1 then 'used' else 'full' end);
    end if;
    if c.ends < current_date then return jsonb_build_object('ok', false, 'why', 'ended'); end if;
    if exists (select 1 from gifts.uses u join gifts.codes x on x.hash = u.hash where u.account = p_account and x.gift = c.gift and not x.off) then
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
      where c.hash = u.hash and u.account = p_account and not c.off and (p_gift is null or c.gift = p_gift) returning c.gift)
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'file', g.file, 'size', g.size, 'sha256', g.sha256, 'key', g.key) order by g.id), '[]'::jsonb)
    from gifts.gifts g where g.id in (select gift from mine)
$$;

drop function public.gifts_add(text, text, date, text[]);
create function public.gifts_add(p_gift text, p_label text, p_ends date, p_hashes text[], p_uses integer default 1) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not exists (select 1 from gifts.gifts where id = p_gift) then return jsonb_build_object('ok', false, 'why', 'gift'); end if;
  insert into gifts.codes (hash, gift, label, ends, uses) select h, p_gift, p_label, p_ends, p_uses from unnest(p_hashes) h on conflict (hash) do nothing;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'added', n);
end $$;

-- taken: how many of a code's places; used_on: the last day; fetched: the most by one account
create or replace function public.gifts_list() returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'gifts', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'size', size, 'sha256', sha256) order by id), '[]'::jsonb) from gifts.gifts),
    'codes', (select coalesce(jsonb_agg(jsonb_build_object('hash', c.hash, 'gift', c.gift, 'label', c.label, 'made', c.made, 'ends', c.ends, 'off', c.off, 'uses', c.uses, 'taken', u.n, 'used', u.n >= c.uses, 'used_on', u.last, 'fetched', u.most) order by c.made, c.hash), '[]'::jsonb)
      from gifts.codes c cross join lateral (select count(*) as n, max(used_on) as last, coalesce(max(fetched), 0) as most from gifts.uses where hash = c.hash) u))
$$;

revoke execute on function public.gifts_add(text, text, date, text[], integer) from public, anon, authenticated;
grant execute on function public.gifts_add(text, text, date, text[], integer) to service_role;
