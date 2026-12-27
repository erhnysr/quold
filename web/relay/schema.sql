-- The mailbox between a computer and a phone. It holds sealed boxes for a day and can read none of them.
create schema if not exists relay;

create table relay.boxes (
  id bigint generated always as identity primary key,
  channel text not null,
  side text not null,
  box text not null,
  at timestamptz not null default now()
);
create index boxes_channel_side_id on relay.boxes (channel, side, id);
create index boxes_at on relay.boxes (at);
alter table relay.boxes enable row level security;

create function public.relay_post(p_channel text, p_side text, p_box text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_channel !~ '^[A-Za-z0-9_-]{22}$' or p_side not in ('computer', 'phone')
    or length(p_box) > 16384 or p_box !~ '^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$' then
    return 'bad';
  end if;
  delete from relay.boxes where at < now() - interval '1 day';
  if (select count(*) from relay.boxes) >= 20000 then
    return 'full';
  end if;
  insert into relay.boxes (channel, side, box) values (p_channel, p_side, p_box);
  delete from relay.boxes where channel = p_channel and id <= (
    select id from relay.boxes where channel = p_channel order by id desc offset 40 limit 1
  );
  return 'ok';
end $$;

create function public.relay_read(p_channel text, p_side text, p_after bigint) returns table (n bigint, box text)
language sql stable security definer set search_path = '' as $$
  select id, b.box from relay.boxes b
  where channel = p_channel and side = p_side and id > p_after and at > now() - interval '1 day'
  order by id limit 40;
$$;

-- Only the relay function may call these, not the public API.
revoke all on schema relay from public, anon, authenticated;
revoke execute on function public.relay_post(text, text, text) from public, anon, authenticated;
revoke execute on function public.relay_read(text, text, bigint) from public, anon, authenticated;
grant execute on function public.relay_post(text, text, text) to service_role;
grant execute on function public.relay_read(text, text, bigint) to service_role;
