create schema if not exists radar_private;
revoke all on schema radar_private from public;
grant usage on schema radar_private to authenticated, service_role;

create table public.workspaces (
  id uuid primary key default gen_random_uuid(), name text not null,
  criteria text not null default '', created_at timestamptz not null default now()
);
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check(role in ('owner','member')),
  display_name text check(length(display_name) between 1 and 120),
  primary key(workspace_id,user_id)
);
create index workspace_members_user on public.workspace_members(user_id,workspace_id);
create table public.properties (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  status text not null default 'new' check(status in ('new','interested','contacted','visit','negotiating','archived')),
  position bigint not null default 0, first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(), archived_at timestamptz,
  observed jsonb not null default '{}', manual jsonb not null default '{}',
  unique(workspace_id,id)
);
create index properties_board on public.properties(workspace_id,status,position);
create table public.listings (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null,
  property_id uuid not null, source text not null, external_id text, url text not null,
  last_seen timestamptz not null, availability text not null
    check(availability in ('available','unknown','unavailable')),
  evidence jsonb not null default '[]',
  observed jsonb not null default '{}',
  foreign key(workspace_id,property_id) references public.properties(workspace_id,id) on delete cascade,
  unique(workspace_id,id), unique(workspace_id,url), unique(workspace_id,source,external_id)
);
create table public.listing_keys (
  workspace_id uuid not null, listing_id uuid not null, key text not null,
  primary key(workspace_id,key),
  foreign key(workspace_id,listing_id) references public.listings(workspace_id,id) on delete cascade
);
create table public.price_history (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null, property_id uuid not null,
  observed_at timestamptz not null, recorded_at timestamptz not null default clock_timestamp(), price_cents bigint not null check(price_cents>=0 and price_cents<=1000000000),
  source text not null, event_key text not null,
  foreign key(workspace_id,property_id) references public.properties(workspace_id,id) on delete cascade,
  unique(workspace_id,property_id,event_key)
);
create table public.property_entries (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null, property_id uuid not null,
  kind text not null check(kind in ('note','contact','visit','offer','check')),
  body text not null check(length(body) between 1 and 4000), event_at timestamptz, amount_cents bigint check(amount_cents>=0),
  done boolean not null default false, created_at timestamptz not null default now(),
  foreign key(workspace_id,property_id) references public.properties(workspace_id,id) on delete cascade
);
create table public.activity_log (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
  property_id uuid references public.properties on delete set null,
  label text not null, created_at timestamptz not null default now()
);
create table public.import_runs (
  workspace_id uuid not null references public.workspaces on delete cascade, run_id text not null,
  payload_hash bytea not null, errors jsonb not null default '[]', result jsonb not null, created_at timestamptz not null default now(),
  primary key(workspace_id,run_id)
);
create table public.suppression_keys (
  workspace_id uuid not null references public.workspaces on delete cascade, key text not null,
  primary key(workspace_id,key)
);
create table radar_private.rate_limits (
  workspace_id uuid not null references public.workspaces on delete cascade,
  actor text not null, bucket timestamptz not null, hits int not null,
  primary key(workspace_id,actor)
);
create index listing_keys_listing on public.listing_keys(workspace_id,listing_id);
create index listings_property on public.listings(workspace_id,property_id);
create index entries_property on public.property_entries(workspace_id,property_id);
create index prices_property on public.price_history(workspace_id,property_id,observed_at desc);
create index activities_workspace on public.activity_log(workspace_id,created_at desc);
create index activities_property on public.activity_log(property_id);
create index imports_workspace on public.import_runs(workspace_id,created_at desc);

create function radar_private.member(w uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.workspace_members where workspace_id=w and user_id=(select auth.uid()));
$$;
revoke all on function radar_private.member(uuid) from public;
grant execute on function radar_private.member(uuid) to authenticated;

do $$
declare tbl text;
begin
  foreach tbl in array array['workspaces','workspace_members','properties','listings','listing_keys','price_history','property_entries','activity_log','import_runs','suppression_keys'] loop
    execute format('alter table public.%I enable row level security',tbl);
    execute format('revoke all on public.%I from public, anon, authenticated',tbl);
    if tbl not in ('suppression_keys','listing_keys') then
      execute format('grant select on public.%I to authenticated',tbl);
      execute format('create policy members_read on public.%I for select to authenticated using (radar_private.member(%I))',
        tbl,case when tbl='workspaces' then 'id' else 'workspace_id' end);
    end if;
  end loop;
end $$;

create function radar_private.limit_request(w uuid, caller text, maximum int) returns boolean
language sql set search_path='' as $$
  insert into radar_private.rate_limits as r(workspace_id,actor,bucket,hits)
  values(w,caller,date_trunc('minute',now()),1)
  on conflict(workspace_id,actor) do update
    set hits=case when r.bucket<excluded.bucket then 1 else least(r.hits+1,maximum+1) end, bucket=excluded.bucket
  returning hits<=maximum;
$$;
revoke all on function radar_private.limit_request(uuid,text,int) from public;

create function radar_private.valid_fields(value jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare
  key text;
  field jsonb;
  field_type text;
  raw text;
begin
  if jsonb_typeof(value) is distinct from 'object' then return false; end if;
  for key,field in select * from jsonb_each(value) loop
    field_type:=jsonb_typeof(field);
    if field_type='null' then continue; end if;
    raw:=field #>> '{}';
    case
      when key in ('priceCents','condoCents','totalAreaM2','footprintM2','buildAreaM2','usefulAreaM2','grossAreaM2','year','floor','lat','lng','score') then
        if field_type<>'number' then return false; end if;
        if key in ('priceCents','condoCents') and (raw::numeric<0 or raw::numeric>1000000000 or raw::numeric<>trunc(raw::numeric)) then return false; end if;
        if key='lat' and raw::numeric not between -90 and 90 then return false; end if;
        if key='lng' and raw::numeric not between -180 and 180 then return false; end if;
        if key='score' and raw::numeric not between 0 and 100 then return false; end if;
      when key in ('approximate','water','electricity','sewer','lift','garage','balcony') then
        if field_type<>'boolean' then return false; end if;
      when key in ('url','photoUrl') then
        if field_type<>'string' or length(raw)>2048 or raw !~* '^https?://[^[:space:]]+$' then return false; end if;
      when key in ('photoUrls','evidence','pros','cons') then
        if field_type<>'array' or jsonb_array_length(field)>20 then return false; end if;
        if exists(select 1 from jsonb_array_elements(field) as el
          where jsonb_typeof(el)<>'string' or length(el #>> '{}')>2048) then return false; end if;
      when key='scoreBreakdown' then
        if field_type<>'object' or exists(select 1 from jsonb_each(field) as el where jsonb_typeof(el.value) not in ('null','number')) then return false; end if;
      when key in ('title','location','type','source','typology','urbanClass','feasibility','access','slope','sun','travelEvidence','condition','energy','availability','analysis') then
        if field_type<>'string' or length(raw)>(case when key='analysis' then 4000 else 300 end) then return false; end if;
      else
        return false;
    end case;
  end loop;
  return true;
end;
$$;
revoke all on function radar_private.valid_fields(jsonb) from public;

create function radar_private.apply(w uuid, payload jsonb, integrated boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); action text:=payload->>'action'; p uuid;
  item jsonb; b jsonb; old_run public.import_runs; known public.listings;
  f jsonb; old_price bigint; new_price bigint; ts timestamptz;
  dst text; target uuid; previous_price bigint; old_fields jsonb; i int:=0; row_id uuid;
  created int:=0; updated int:=0; older int:=0; suppressed int:=0; changes int:=0; duplicates int:=0;
  report jsonb; fingerprint bytea; matches int; source_id text; url_key text; ext_key text; label text;
begin
  if octet_length(payload::text)>1048576 then raise exception 'payload too large'; end if;
  if integrated then
    if current_setting('role')<>'service_role' or action<>'import' then raise insufficient_privilege; end if;
  elsif actor is null or not radar_private.member(w) then
    raise insufficient_privilege;
  end if;
  if not radar_private.limit_request(w,case when integrated then 'integration' else actor::text end,case when integrated then 10 else 60 end) then
    return '{"limited":true}';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(w::text,0));
  p:=nullif(payload->>'id','')::uuid;
  if action='import' then
    b:=payload->'batch';
    fingerprint:=sha256(convert_to(b::text,'UTF8'));
    select * into old_run from public.import_runs where workspace_id=w and run_id=b->>'runId';
    if found then
      if old_run.payload_hash<>fingerprint then return '{"conflict":true}'; end if;
      return old_run.result||'{"replayed":true}';
    end if;
    if jsonb_typeof(b->'items') is distinct from 'array' or jsonb_array_length(b->'items')>100 then
      raise exception 'invalid batch';
    end if;
    if b->>'schemaVersion' is distinct from '1' or coalesce(length(b->>'runId'),0) not between 1 and 128 then
      raise exception 'invalid batch';
    end if;
    ts:=(b->>'observedAt')::timestamptz;
    if ts is null then raise exception 'invalid observation date'; end if;
    for item in select value from jsonb_array_elements(b->'items') loop
      f:=item-'externalId';
      if not radar_private.valid_fields(f) or coalesce(item->>'type','') not in ('land','apartment')
        or coalesce(length(item->>'title'),0)=0 or coalesce(length(item->>'source'),0) not between 1 and 80
        or coalesce(length(item->>'location'),0)=0 or item->>'url' is null
        or coalesce(item->>'availability','') not in ('unknown','available','unavailable')
        or coalesce(length(item->>'externalId'),0)>180
        or ((item->>'lat') is null) <> ((item->>'lng') is null)
        or (item->>'availability'='unavailable' and coalesce(jsonb_array_length(item->'evidence'),0)=0) then
        raise exception 'invalid observation';
      end if;
      source_id:=item->>'externalId';
      url_key:='url:'||(item->>'url');
      ext_key:='id:'||jsonb_build_array(item->>'source',source_id)::text;
      if exists(select 1 from public.suppression_keys where workspace_id=w and (key=url_key or (source_id is not null and key=ext_key))) then
        suppressed:=suppressed+1;
        continue;
      end if;
      select count(distinct listing_id) into matches from public.listing_keys where workspace_id=w
        and (key=url_key or (source_id is not null and key=ext_key));
      if matches>1 then duplicates:=duplicates+1; continue; end if;
      select l.* into known from public.listings l where l.workspace_id=w
        and l.id in (select listing_id from public.listing_keys where workspace_id=w and (key=url_key or (source_id is not null and key=ext_key)));
      if found and known.last_seen>ts then
        older:=older+1;
        continue;
      end if;
      new_price:=(item->>'priceCents')::bigint;
      if known.id is null then
        select count(*) into matches from public.properties where workspace_id=w and manual->>'url'=item->>'url';
        if matches=1 then
          select id into p from public.properties where workspace_id=w and manual->>'url'=item->>'url';
          insert into public.listings(workspace_id,property_id,source,external_id,url,last_seen,availability,evidence,observed)
          values(w,p,item->>'source',source_id,item->>'url',ts,item->>'availability',coalesce(item->'evidence','[]'),f)
          returning * into known;
        end if;
      end if;
      if known.id is null then
        if matches>1 or exists(select 1 from public.properties where workspace_id=w and lower((observed||manual)->>'location')=lower(item->>'location')
          and lower((observed||manual)->>'title')=lower(item->>'title') and (observed||manual)->>'type'=item->>'type') then
          duplicates:=duplicates+1;
          f:=f||'{"possibleDuplicate":true}';
        end if;
        insert into public.properties(workspace_id,observed,first_seen,last_seen,position)
        values(w,f,ts,ts,coalesce((select max(position)+1 from public.properties where workspace_id=w and status='new'),0))
        returning id into p;
        insert into public.listings(workspace_id,property_id,source,external_id,url,last_seen,availability,evidence,observed)
        values(w,p,item->>'source',source_id,item->>'url',ts,item->>'availability',coalesce(item->'evidence','[]'),f)
        returning * into known;
        created:=created+1;
        label:='Imóvel importado';
      else
        p:=known.property_id;
        update public.listings set last_seen=ts, evidence=coalesce(item->'evidence','[]'),
          observed=f, availability=case when item->>'availability'='unknown' then known.availability else item->>'availability' end,
          external_id=coalesce(known.external_id,source_id)
        where id=known.id;
        if exists(select 1 from public.properties where id=p and last_seen>ts and observed<>'{}') then older:=older+1; continue; end if;
        if item->>'availability'='unknown' and known.availability<>'unknown' then
          f:=jsonb_set(f,'{availability}',to_jsonb(known.availability));
        end if;
        update public.properties set observed=(observed||f), last_seen=greatest(last_seen,ts) where id=p;
        updated:=updated+1;
        label:=null;
      end if;
      insert into public.listing_keys(workspace_id,listing_id,key) values(w,known.id,url_key) on conflict do nothing;
      if source_id is not null then
        insert into public.listing_keys(workspace_id,listing_id,key) values(w,known.id,ext_key) on conflict do nothing;
      end if;
      select price_cents into old_price from public.price_history where property_id=p and source<> 'manual' order by observed_at desc, recorded_at desc,id desc limit 1;
      if new_price is not null and new_price is distinct from old_price then
        insert into public.price_history(workspace_id,property_id,observed_at,price_cents,source,event_key)
        values(w,p,ts,new_price,'portal: '||(item->>'source'),'import:'||length(b->>'runId')||':'||(b->>'runId')||':'||i) on conflict do nothing;
        if found and old_price is not null then
          changes:=changes+1;
          label:=case when new_price<old_price then 'Descida de preço' else 'Preço atualizado' end;
        end if;
      end if;
      if label is not null then insert into public.activity_log(workspace_id,property_id,label) values(w,p,label); end if;
      i:=i+1;
    end loop;
    report:=jsonb_build_object('created',created,'updated',updated,'older',older,'suppressed',suppressed,'priceChanges',changes,'possibleDuplicates',duplicates,'sourceErrors',coalesce(jsonb_array_length(b->'errors'),0));
    insert into public.import_runs(workspace_id,run_id,payload_hash,errors,result) values(w,b->>'runId',fingerprint,coalesce(b->'errors','[]'),report);
    return report;
  elsif action='criteria' then
    update public.workspaces set criteria=left(payload->>'value',10000) where id=w;
    return '{"ok":true}';
  elsif action in ('check','removeEntry') then
    if action='check' then
      update public.property_entries set done=(payload->>'done')::boolean where workspace_id=w and id=p and kind='check';
    else
      delete from public.property_entries where workspace_id=w and id=p;
    end if;
    if not found then return '{"missing":true}'; end if;
    return '{"ok":true}';
  end if;
  if p is not null and not exists(select 1 from public.properties where workspace_id=w and id=p) then
    return '{"missing":true}';
  end if;
  if action in ('save','patch') then
    f:=payload->'data';
    if not radar_private.valid_fields(f) then raise exception 'invalid patch'; end if;
    if action='patch' and p is null then return '{"missing":true}'; end if;
    select observed||manual into old_fields from public.properties where id=p;
    if coalesce(length((coalesce(old_fields,'{}')||f)->>'title'),0) not between 1 and 300
      or coalesce(length((coalesce(old_fields,'{}')||f)->>'location'),0) not between 1 and 300
      or coalesce((coalesce(old_fields,'{}')||f)->>'type','') not in ('land','apartment') then
      raise exception 'invalid property';
    end if;
    if p is null then
      insert into public.properties(workspace_id,manual,position)
      values(w,f,coalesce((select max(position)+1 from public.properties where workspace_id=w and status='new'),0))
      returning id into p;
      label:='Imóvel criado';
    else
      select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into f from jsonb_each(f)
      where (old_fields->key) is distinct from value;
      if f='{}' then return jsonb_build_object('id',p); end if;
      if (((old_fields||f)->>'lat') is null) <> (((old_fields||f)->>'lng') is null) then
        raise exception 'invalid coordinates';
      end if;
      update public.properties set manual=manual||f where id=p;
      previous_price:=(old_fields->>'priceCents')::bigint;
      label:='Ficha editada';
    end if;
    new_price:=(f->>'priceCents')::bigint;
    select price_cents into old_price from public.price_history where property_id=p order by observed_at desc, recorded_at desc,id desc limit 1;
    if new_price is not null and new_price is distinct from previous_price and new_price is distinct from old_price then
      insert into public.price_history(workspace_id,property_id,observed_at,price_cents,source,event_key)
      values(w,p,clock_timestamp(),new_price,'manual',gen_random_uuid()::text);
    end if;
  elsif action='move' then
    dst:=payload->>'status'; target:=(payload->>'before')::uuid;
    if target=p then return '{"ok":true}'; end if;
    for row_id in select id from public.properties where workspace_id=w and status=dst and id<>p order by position,id loop
      if row_id=target then
        update public.properties set position=i where id=p;
        i:=i+1;
      end if;
      update public.properties set position=i where id=row_id;
      i:=i+1;
    end loop;
    if target is null or not exists(select 1 from public.properties where workspace_id=w and id=target and status=dst) then
      update public.properties set position=i where id=p;
    end if;
    update public.properties set status=dst,archived_at=case when dst='archived' then coalesce(archived_at,now()) end where id=p;
    label:='Estado ou posição atualizados';
  elsif action='entry' then
    insert into public.property_entries(workspace_id,property_id,kind,body,event_at,amount_cents)
    values(w,p,payload->>'kind',payload->>'body',(payload->>'eventAt')::timestamptz,(payload->>'amount')::bigint);
    label:='Ficha atualizada';
  elsif action='delete' then
    if (payload->>'suppress')::boolean then
      insert into public.suppression_keys(workspace_id,key)
      select w,k.key from public.listing_keys k join public.listings l on l.workspace_id=k.workspace_id and l.id=k.listing_id where l.property_id=p
      union select w,'url:'||(manual->>'url') from public.properties where id=p and manual->>'url' is not null
      on conflict do nothing;
    end if;
    delete from public.properties where workspace_id=w and id=p;
    insert into public.activity_log(workspace_id,label) values(w,'Imóvel eliminado');
    return '{"ok":true}';
  else
    raise exception 'invalid action';
  end if;
  insert into public.activity_log(workspace_id,property_id,label) values(w,p,label);
  return jsonb_build_object('id',p);
end;
$$;
revoke all on function radar_private.apply(uuid,jsonb,boolean) from public;
grant execute on function radar_private.apply(uuid,jsonb,boolean) to authenticated,service_role;

create function public.radar_mutate(w uuid, payload jsonb) returns jsonb
language sql security invoker set search_path='' as $$
  select radar_private.apply(w,payload,false);
$$;
create function public.radar_ingest(w uuid, payload jsonb) returns jsonb
language sql security invoker set search_path='' as $$
  select radar_private.apply(w,jsonb_build_object('action','import','batch',payload),true);
$$;
revoke all on function public.radar_mutate(uuid,jsonb),public.radar_ingest(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.radar_mutate(uuid,jsonb) to authenticated;
grant execute on function public.radar_ingest(uuid,jsonb) to service_role;
