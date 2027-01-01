-- A drop can be had more than once: every code of its own brings one more. A code still counts once for a player, and a
-- decal they have already is still "spare" (the code stays good for somebody else).
--
-- What is a drop the server does not know. BoostHub says for which gifts it can count (p_again): the drops this player has.
-- One from before v0.3.0-beta.41 cannot count and says nothing, so nothing changes for it and no code is lost there.
-- Only two functions change; no table, code or decal that is there is touched.

drop function public.gifts_redeem(text, text);
create function public.gifts_redeem(p_hash text, p_account text, p_again text[] default '{}') returns jsonb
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
    if c.ends < current_date then return jsonb_build_object('ok', false, 'why', 'ended'); end if;
    if not (c.gift = any (coalesce(p_again, '{}')))
      and exists (select 1 from gifts.uses u join gifts.codes x on x.hash = u.hash where u.account = p_account and x.gift = c.gift and not x.off) then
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

-- n: how many codes of theirs brought it
create or replace function public.gifts_mine(p_account text, p_gift text default null) returns jsonb
language sql security definer set search_path = '' as $$
  with mine as (
    update gifts.uses u set fetched = u.fetched + 1 from gifts.codes c
      where c.hash = u.hash and u.account = p_account and not c.off and (p_gift is null or c.gift = p_gift) returning c.gift),
  counted as (select gift, count(*) as n from mine group by gift)
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'file', g.file, 'size', g.size, 'sha256', g.sha256, 'key', g.key, 'n', m.n) order by g.id), '[]'::jsonb)
    from gifts.gifts g join counted m on m.gift = g.id
$$;

revoke execute on function public.gifts_redeem(text, text, text[]) from public, anon, authenticated;
grant execute on function public.gifts_redeem(text, text, text[]) to service_role;
