begin;
create schema sintonia_private;
revoke all on schema sintonia_private from public, anon, authenticated;
create table sintonia_private.control(id int primary key check(id=1), setup_hash bytea, invite_hash bytea, invite_until timestamptz);
insert into sintonia_private.control(id) values(1);
create table sintonia_private.member(slot int primary key check(slot in (1,2)), token_hash bytea unique not null, token_until timestamptz not null, affection text not null default 'gray' check(affection in ('gray','green','yellow','red')), intimacy text not null default 'gray' check(intimacy in ('gray','green','yellow','red')), note text not null default '' check(char_length(note)<=240), updated_at timestamptz, expires_at timestamptz);
alter table sintonia_private.control enable row level security;
alter table sintonia_private.member enable row level security;
revoke all on all tables in schema sintonia_private from public, anon, authenticated;
create function public.sintonia_request(p_action text,p_token text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare c sintonia_private.control%rowtype; s int; n int; t text; i text; a text; b text; msg text; h text; mine jsonb; partner jsonb; result jsonb; ts timestamptz := clock_timestamp();
empty_state jsonb := '{"affection":"gray","intimacy":"gray","note":"","updatedAt":null,"expiresAt":null}'::jsonb;
begin
 if p_action is null or p_action not in ('state','create','join','invite','update','unlink') then return jsonb_build_object('error','Accion invalida.'); end if;
 if p_action='state' and coalesce(p_token,'') !~ '^[0-9a-f]{64}$' then return '{"authenticated":false}'::jsonb; end if;
 select * into c from sintonia_private.control where id=1 for update;
 select slot into s from sintonia_private.member where p_token ~ '^[0-9a-f]{64}$' and token_hash=sha256(convert_to(p_token,'UTF8')) and token_until>ts;
 select count(*) into n from sintonia_private.member;
 if p_action='create' then
  if n<>0 or c.setup_hash is null or coalesce(p_data->>'setupKey','') !~ '^[0-9a-f]{64}$' or c.setup_hash<>sha256(convert_to(p_data->>'setupKey','UTF8')) then return jsonb_build_object('error','Clave invalida o espacio ya creado.'); end if;
  s:=1;
 elsif p_action='join' then
  if n<>1 or s is not null or c.invite_until is null or c.invite_until<=ts or c.invite_hash is null or coalesce(p_data->>'invite','') !~ '^[0-9a-f]{64}$' or c.invite_hash<>sha256(convert_to(p_data->>'invite','UTF8')) then return jsonb_build_object('error','Invitacion invalida o vencida.'); end if;
  s:=2;
 elsif s is null then
  if p_action='state' then return '{"authenticated":false}'::jsonb; end if;
  return jsonb_build_object('error','Acceso no autorizado.');
 end if;
 if s is not null then update sintonia_private.member set token_until=ts+interval '30 days' where slot=s and token_until>ts and token_until<ts+interval '29 days'; end if;
 if p_action in ('create','join') then
  t:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
  insert into sintonia_private.member(slot,token_hash,token_until) values(s,sha256(convert_to(t,'UTF8')),ts+interval '30 days');
 end if;

 if p_action='create' then update sintonia_private.control set setup_hash=null where id=1; end if;
 if p_action in ('create','invite') then
  if s<>1 or exists(select 1 from sintonia_private.member where slot=2) then return jsonb_build_object('error','El espacio ya esta vinculado.'); end if;
  i:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
  update sintonia_private.control set invite_hash=sha256(convert_to(i,'UTF8')),invite_until=ts+interval '15 minutes' where id=1;
 elsif p_action='join' then
  update sintonia_private.control set invite_hash=null,invite_until=null where id=1;
 elsif p_action='unlink' then
  delete from sintonia_private.member where slot in (1,2);
  update sintonia_private.control set invite_hash=null,invite_until=null where id=1;
  return '{"authenticated":false}'::jsonb;
 elsif p_action='update' then
  a:=p_data->>'affection'; b:=p_data->>'intimacy'; msg:=coalesce(p_data->>'note',''); h:=p_data->>'expiresIn';
  if a is null or b is null or h is null or a not in ('gray','green','yellow','red') or b not in ('gray','green','yellow','red') or h not in ('1','3','6','12','24') or char_length(msg)>240 then return jsonb_build_object('error','Estado invalido.'); end if;
  if a='gray' and b='gray' and msg='' then
   update sintonia_private.member set affection='gray',intimacy='gray',note='',updated_at=null,expires_at=null where slot=s;
  else
   update sintonia_private.member set affection=a,intimacy=b,note=msg,updated_at=ts,expires_at=ts+make_interval(hours=>h::int) where slot=s;
  end if;
 end if;
 update sintonia_private.member set affection='gray',intimacy='gray',note='',updated_at=null,expires_at=null where expires_at<=ts;
 select jsonb_build_object('affection',affection,'intimacy',intimacy,'note',note,'updatedAt',updated_at,'expiresAt',expires_at) into mine from sintonia_private.member where slot=s;
 select jsonb_build_object('affection',affection,'intimacy',intimacy,'note',note,'updatedAt',updated_at,'expiresAt',expires_at) into partner from sintonia_private.member where slot<>s and token_until>ts;
 result:=jsonb_build_object('authenticated',true,'paired',partner is not null,'me',coalesce(mine,empty_state),'partner',coalesce(partner,empty_state));
 if p_action in ('create','join','update') then result:=jsonb_build_object('snapshot',result); end if;
 if t is not null then result:=result||jsonb_build_object('sessionToken',t); end if;
 if i is not null then result:=result||jsonb_build_object('invite',i); end if;
 return result;
end;$fn$;
revoke all on function public.sintonia_request(text,text,jsonb) from public, authenticated;
grant execute on function public.sintonia_request(text,text,jsonb) to anon;
commit;
