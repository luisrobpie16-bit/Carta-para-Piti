-- Additive migration. Never deletes or reads personal state into results.
begin;
create extension if not exists pg_net;
create table if not exists sintonia_private.push_subscription(
 endpoint text primary key, owner_hash bytea not null references sintonia_private.member(token_hash) on delete cascade,
 p256dh text not null, auth text not null
);
create index if not exists push_subscription_owner on sintonia_private.push_subscription(owner_hash);
create table if not exists sintonia_private.push_event(
 id uuid primary key default gen_random_uuid(), owner_hash bytea not null references sintonia_private.member(token_hash) on delete cascade,
 created_at timestamptz not null default now()
);
alter table sintonia_private.push_subscription enable row level security;
alter table sintonia_private.push_event enable row level security;
revoke all on sintonia_private.push_subscription,sintonia_private.push_event from public,anon,authenticated;
create or replace function public.sintonia_push_request(p_action text,p_token text,p_subscription jsonb)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare owner bytea; ep text; pub text; key1 text; key2 text;
begin
 if coalesce(p_token,'') !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error','Acceso no autorizado.'); end if;
 select token_hash into owner from sintonia_private.member where token_hash=sha256(convert_to(p_token,'UTF8')) and token_until>clock_timestamp() for update;
 if owner is null then return jsonb_build_object('error','Acceso no autorizado.'); end if;
 if p_action='config' then
  select decrypted_secret into pub from vault.decrypted_secrets where name='sintonia_vapid_public';
  return jsonb_build_object('publicKey',pub);
 end if;
 ep:=p_subscription->>'endpoint';
 if p_action='status' then return jsonb_build_object('enabled',exists(select 1 from sintonia_private.push_subscription where endpoint=ep and owner_hash=owner)); end if; if p_action='unsubscribe' then
  delete from sintonia_private.push_subscription where endpoint=ep and owner_hash=owner;
  return '{"ok":true}'::jsonb;
 end if;
 if p_action is distinct from 'subscribe' then return jsonb_build_object('error','Acción inválida.'); end if;
 key1:=p_subscription->'keys'->>'p256dh'; key2:=p_subscription->'keys'->>'auth';
 if ep is null or length(ep)>2048 or ep !~ '^https://([a-zA-Z0-9-]+[.])*push[.]apple[.]com/|^https://fcm[.]googleapis[.]com/|^https://updates[.]push[.]services[.]mozilla[.]com/|^https://([a-zA-Z0-9-]+[.])*notify[.]windows[.]com/' or coalesce(key1,'') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(key2,'') !~ '^[A-Za-z0-9_-]{22}$' then
  return jsonb_build_object('error','Suscripción push inválida.');
 end if;
 if exists(select 1 from sintonia_private.push_subscription where endpoint=ep and owner_hash<>owner) then return jsonb_build_object('error','Este dispositivo pertenece a otro acceso.'); end if;
 if not exists(select 1 from sintonia_private.push_subscription where endpoint=ep) and (select count(*) from sintonia_private.push_subscription where owner_hash=owner)>=4 then return jsonb_build_object('error','Límite de dispositivos alcanzado.'); end if;
 insert into sintonia_private.push_subscription(endpoint,owner_hash,p256dh,auth) values(ep,owner,key1,key2)
 on conflict(endpoint) do update set p256dh=excluded.p256dh,auth=excluded.auth where sintonia_private.push_subscription.owner_hash=owner;
 return '{"ok":true}'::jsonb;
end;$$;
revoke all on function public.sintonia_push_request(text,text,jsonb) from public,authenticated;
grant execute on function public.sintonia_push_request(text,text,jsonb) to anon;
-- A single-use event ID, not a member token or any emotional state.
create or replace function public.sintonia_push_claim(p_event uuid)
 returns table(endpoint text,p256dh text,auth text)
 language sql security definer set search_path='' as $$
 with claimed as (delete from sintonia_private.push_event where id=p_event returning owner_hash,created_at)
 select s.endpoint,s.p256dh,s.auth from claimed c join sintonia_private.push_subscription s on s.owner_hash=c.owner_hash
 join sintonia_private.member m on m.token_hash=c.owner_hash and m.token_until>clock_timestamp()
 where c.created_at>clock_timestamp()-interval '5 minutes';
$$;
revoke all on function public.sintonia_push_claim(uuid) from public,anon,authenticated;
grant execute on function public.sintonia_push_claim(uuid) to service_role;
create or replace function public.sintonia_push_drop(p_endpoint text,p_p256dh text,p_auth text)
 returns void language sql security definer set search_path='' as $$
 delete from sintonia_private.push_subscription where endpoint=p_endpoint and p256dh=p_p256dh and auth=p_auth;
$$;
revoke all on function public.sintonia_push_drop(text,text,text) from public,anon,authenticated;
grant execute on function public.sintonia_push_drop(text,text,text) to service_role;
create or replace function sintonia_private.notify_partner() returns trigger language plpgsql security definer set search_path='' as $$
declare recipient bytea; event_id uuid; hook text;
begin
 -- Explicit save/clear only. Polling, session renewal and automatic expiration do not notify.
 if new.updated_at is not distinct from old.updated_at then return new; end if;
 if new.updated_at is null and (old.expires_at is null or old.expires_at<=clock_timestamp()) then return new; end if;
 select m.token_hash into recipient from sintonia_private.member m where m.slot<>new.slot and m.token_until>clock_timestamp()
 and exists(select 1 from sintonia_private.push_subscription s where s.owner_hash=m.token_hash);
 if recipient is null then return new; end if;
 select decrypted_secret into hook from vault.decrypted_secrets where name='sintonia_push_hook';
 if hook is null then return new; end if;
 delete from sintonia_private.push_event where created_at<clock_timestamp()-interval '5 minutes';
 insert into sintonia_private.push_event(owner_hash) values(recipient) returning id into event_id;
 perform net.http_post(url:='https://dndegtwywqylyvvnfyzg.supabase.co/functions/v1/sintonia-push',
 headers:=jsonb_build_object('Content-Type','application/json','x-sintonia-hook',hook),
 body:=jsonb_build_object('event',event_id),timeout_milliseconds:=5000);
 return new;
 exception when others then
  -- Push failures must not prevent publishing a state.
  return new;
end;$$;
revoke all on function sintonia_private.notify_partner() from public,anon,authenticated;
drop trigger if exists sintonia_notify_partner on sintonia_private.member;
create trigger sintonia_notify_partner after update of updated_at on sintonia_private.member for each row execute function sintonia_private.notify_partner();
commit;