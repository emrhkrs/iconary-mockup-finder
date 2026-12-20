begin;
create unique index if not exists video_order_active on public.video_access_codes(video_id,order_number) where is_active;
create table if not exists public.video_attempts (
  client_key text primary key, started_at timestamptz not null, attempts int not null
);
alter table public.video_attempts enable row level security;
create policy video_backend on public.video_attempts for all to service_role using (true) with check (true);
revoke all on public.video_attempts from public,anon,authenticated;

create or replace function public.video_limit(client text) returns boolean
language plpgsql set search_path = '' as $$
declare n int;
begin
 delete from public.video_attempts where started_at < now()-interval '1 day';
 insert into public.video_attempts as v values(client,now(),1)
 on conflict(client_key) do update set
 attempts=case when v.started_at<now()-interval '5 minutes' then 1 else v.attempts+1 end,
 started_at=case when v.started_at<now()-interval '5 minutes' then now() else v.started_at end
 returning attempts into n;
 return n<=25;
end $$;
create or replace function public.video_unlock(code_digest text, device_digest text) returns text
language plpgsql set search_path = '' as $$
declare license public.video_access_codes%rowtype; asset text;
begin
 select * into license from public.video_access_codes
 where code_hash=code_digest and is_active and revoked_at is null
 and (expires_at is null or expires_at>now()) for update;
 if not found then return null; end if;
 select video_path into asset from public.video_mockups where id=license.video_id and is_active;
 if asset is null then return null; end if;
 update public.video_devices set last_used_at=now()
 where access_code_id=license.id and device_token_hash=device_digest;
 if not found then
   if (select count(*) from public.video_devices where access_code_id=license.id)>=license.max_devices
   then return 'LIMIT'; end if;
   insert into public.video_devices(access_code_id,device_token_hash) values(license.id,device_digest);
 end if;
 update public.video_access_codes set first_used_at=coalesce(first_used_at,now()),last_used_at=now(),usage_count=usage_count+1 where id=license.id;
 return asset;
end $$;
revoke execute on function public.video_limit(text),public.video_unlock(text,text) from public,anon,authenticated;
grant execute on function public.video_limit(text),public.video_unlock(text,text) to service_role;
grant select,insert,update,delete on public.video_attempts to service_role;
commit;
