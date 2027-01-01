-- For the Discord bot (docs/DECAL-CODES.md, "The bot"): the decals by name, how many codes of each are good, what a code is,
-- and new codes with a limit a day. Only adds: no table, code or decal that is there is changed.

-- what a decal is called; the name was only on the owner's PC until now
create table gifts.names (
  gift text primary key references gifts.gifts (id),
  name text not null check (length(name) between 1 and 60),
  kind text not null default 'design' check (kind in ('design', 'still', 'drop'))
);
alter table gifts.names enable row level security;
revoke all on gifts.names from public, anon, authenticated;

create function public.gifts_name(p_list jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  with x as (
    insert into gifts.names (gift, name, kind)
      select g.id, e->>'name', coalesce(e->>'kind', 'design') from jsonb_array_elements(p_list) e join gifts.gifts g on g.id = e->>'id'
      on conflict (gift) do update set name = excluded.name, kind = excluded.kind returning 1)
  select jsonb_build_object('named', (select count(*) from x))
$$;

-- every decal with its codes counted: free (for one player), used, off, ended; many: codes for many players
create function public.gifts_stock() returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', coalesce(n.name, g.id), 'kind', coalesce(n.kind, 'design'),
      'free', s.free, 'used', s.used, 'off', s.off, 'ended', s.ended, 'many', s.many) order by coalesce(n.name, g.id)), '[]'::jsonb)
  from gifts.gifts g left join gifts.names n on n.gift = g.id cross join lateral (
    select count(*) filter (where c.off) as off,
      count(*) filter (where not c.off and u.n >= c.uses) as used,
      count(*) filter (where not c.off and u.n < c.uses and c.ends < current_date) as ended,
      count(*) filter (where not c.off and u.n < c.uses and (c.ends is null or c.ends >= current_date) and c.uses = 1) as free,
      count(*) filter (where not c.off and u.n < c.uses and (c.ends is null or c.ends >= current_date) and c.uses > 1) as many
    from gifts.codes c cross join lateral (select count(*) as n from gifts.uses where hash = c.hash) u where c.gift = g.id) s
$$;

-- what these codes are; one that is not in the answer does not exist
create function public.gifts_look(p_hashes text[]) returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('hash', c.hash, 'gift', c.gift, 'name', coalesce(n.name, c.gift), 'made', c.made, 'ends', c.ends, 'off', c.off,
      'uses', c.uses, 'taken', u.n, 'used_on', u.last,
      'is', case when c.off then 'off' when u.n >= c.uses then 'used' when c.ends < current_date then 'ended' else 'free' end)), '[]'::jsonb)
  from gifts.codes c left join gifts.names n on n.gift = c.gift
    cross join lateral (select count(*) as n, max(used_on) as last from gifts.uses where hash = c.hash) u
  where c.hash = any (p_hashes)
$$;

-- new codes by the bot, each for one player. Its key lies on another PC than ours: whoever stole it gets no more than
-- p_most codes a day. One question at a time, so two at once cannot both take the last ones
create function public.gifts_bot_add(p_gift text, p_hashes text[], p_most integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('gifts_bot_add', 0));
  if not exists (select 1 from gifts.gifts where id = p_gift) then return jsonb_build_object('ok', false, 'why', 'gift'); end if;
  select count(*) into n from gifts.codes where label = 'bot' and made = current_date;
  if n + cardinality(p_hashes) > p_most then return jsonb_build_object('ok', false, 'why', 'enough', 'left', greatest(0, p_most - n)); end if;
  insert into gifts.codes (hash, gift, label, uses) select h, p_gift, 'bot', 1 from unnest(p_hashes) h on conflict (hash) do nothing;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'added', n);
end $$;

revoke execute on function public.gifts_name(jsonb), public.gifts_stock(), public.gifts_look(text[]), public.gifts_bot_add(text, text[], integer) from public, anon, authenticated;
grant execute on function public.gifts_name(jsonb), public.gifts_stock(), public.gifts_look(text[]), public.gifts_bot_add(text, text[], integer) to service_role;
