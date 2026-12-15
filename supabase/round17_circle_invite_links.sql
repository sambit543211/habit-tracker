-- Round 17: invite links for a circle (like a WhatsApp group link).
-- Anyone with the link who signs in joins that circle straight away.
-- A link lasts 7 days, stops working when the circle is full (6), and can be reset.

create table if not exists public.circle_invite_links (
  token text primary key,
  circle_id uuid not null references public.circles on delete cascade,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);
create index if not exists circle_invite_links_circle on public.circle_invite_links (circle_id);
alter table public.circle_invite_links enable row level security;
revoke all on public.circle_invite_links from anon, authenticated;

-- The link for a circle you're in (c null = start a new circle first). reset = make a new one; old links stop working.
create or replace function public.circle_link_token(c uuid default null, reset boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); t text; exp timestamptz;
begin
  if me is null then raise exception 'not signed in'; end if;
  if c is null then c := public.circle_create(null);
  elsif not public._member(c) then raise exception 'not_member'; end if;
  if reset then delete from public.circle_invite_links where circle_id = c; end if;
  select token, expires_at into t, exp from public.circle_invite_links
    where circle_id = c and expires_at > now() + interval '1 day' order by created_at desc limit 1;
  if t is null then
    t := replace(gen_random_uuid()::text, '-', '');
    insert into public.circle_invite_links (token, circle_id, created_by) values (t, c, me) returning expires_at into exp;
  end if;
  return jsonb_build_object('token', t, 'circle', c, 'expires', exp);
end $$;

-- What a link leads to, shown before joining (works without an account). First names only, never emails.
create or replace function public.circle_link_info(t text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.circle_invite_links; nm text; who text; n int;
begin
  select * into l from public.circle_invite_links where token = t;
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  if l.expires_at <= now() then return jsonb_build_object('status', 'expired'); end if;
  select name into nm from public.circles where id = l.circle_id;
  select split_part(nullif(trim(p.display_name), ''), ' ', 1) into who from public.profiles p where p.user_id = l.created_by;
  select count(*) into n from public.circle_members where circle_id = l.circle_id and status = 'active';
  return jsonb_build_object('status', case when n >= 6 then 'full' else 'ok' end, 'circle', nm, 'from', coalesce(who, 'A friend'), 'size', n);
end $$;

-- Join the circle behind a link.
create or replace function public.circle_join_link(t text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); l public.circle_invite_links; st text;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into l from public.circle_invite_links where token = t;
  if not found then return 'invalid'; end if;
  if l.expires_at <= now() then return 'expired'; end if;
  select status into st from public.circle_members where circle_id = l.circle_id and user_id = me;
  if st = 'active' then return 'already_member'; end if;
  if (select count(*) from public.circle_members where circle_id = l.circle_id and status = 'active') >= 6 then return 'full'; end if;
  if public._circle_count(me) >= 5 then return 'too_many'; end if;
  if st = 'invited' then
    update public.circle_members set status = 'active' where circle_id = l.circle_id and user_id = me;
    update public.circle_events set seen = true where to_user = me and kind = 'invited' and circle_id = l.circle_id and not seen;
  else
    insert into public.circle_members (circle_id, user_id, status, invited_by) values (l.circle_id, me, 'active', l.created_by);
  end if;
  update public.profiles set circle_enabled = true where user_id = me;
  -- "Kabir joined Gym buddies" for whoever shared the link
  if l.created_by is not null and l.created_by <> me then
    insert into public.circle_events (to_user, actor, kind, circle_id) values (l.created_by, me, 'accepted', l.circle_id);
  end if;
  return 'joined';
end $$;

revoke all on function public.circle_link_token(uuid, boolean), public.circle_link_info(text), public.circle_join_link(text) from public, anon, authenticated;
grant execute on function public.circle_link_token(uuid, boolean), public.circle_join_link(text) to authenticated;
grant execute on function public.circle_link_info(text) to anon, authenticated;
