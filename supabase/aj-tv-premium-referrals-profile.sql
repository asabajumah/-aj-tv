alter table public.aj_profiles add column if not exists avatar_url text;
alter table public.aj_profiles add column if not exists referral_code text;
update public.aj_profiles set referral_code=upper(substr(replace(user_id::text,'-',''),1,10)) where referral_code is null;
create unique index if not exists aj_profiles_referral_code_uidx on public.aj_profiles(referral_code);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('aj-avatars','aj-avatars',true,3145728,array['image/jpeg','image/png','image/webp']) on conflict(id) do update set public=true,file_size_limit=3145728,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists "AJ TV users upload own avatar" on storage.objects;
create policy "AJ TV users upload own avatar" on storage.objects for insert to authenticated with check (bucket_id='aj-avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "AJ TV users update own avatar" on storage.objects;
create policy "AJ TV users update own avatar" on storage.objects for update to authenticated using (bucket_id='aj-avatars' and (storage.foldername(name))[1]=auth.uid()::text) with check (bucket_id='aj-avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "AJ TV public avatar read" on storage.objects;
create policy "AJ TV public avatar read" on storage.objects for select to public using (bucket_id='aj-avatars');
create table if not exists public.aj_referrals(id uuid primary key default gen_random_uuid(),referrer_id uuid not null references auth.users(id) on delete cascade,referred_user_id uuid not null unique references auth.users(id) on delete cascade,status text not null default 'pending' check(status in ('pending','confirmed')),created_at timestamptz not null default now(),confirmed_at timestamptz);
create index if not exists aj_referrals_referrer_status_idx on public.aj_referrals(referrer_id,status);
alter table public.aj_referrals enable row level security;
drop policy if exists "users read own referrals" on public.aj_referrals;
create policy "users read own referrals" on public.aj_referrals for select to authenticated using (auth.uid()=referrer_id);
create table if not exists public.aj_referral_rewards(id uuid primary key default gen_random_uuid(),referrer_id uuid not null references auth.users(id) on delete cascade,confirmed_count integer not null,created_at timestamptz not null default now());
alter table public.aj_referral_rewards enable row level security;
drop policy if exists "users read own referral rewards" on public.aj_referral_rewards;
create policy "users read own referral rewards" on public.aj_referral_rewards for select to authenticated using (auth.uid()=referrer_id);
create or replace function public.aj_handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare ref_code text; referrer uuid;
begin
 insert into public.aj_profiles(user_id,display_name,referral_code) values(new.id,coalesce(new.raw_user_meta_data->>'name',split_part(coalesce(new.email,''),'@',1)),upper(substr(replace(new.id::text,'-',''),1,10))) on conflict(user_id) do update set referral_code=coalesce(public.aj_profiles.referral_code,excluded.referral_code);
 ref_code:=upper(coalesce(new.raw_user_meta_data->>'referral_code',''));
 if ref_code<>'' then select user_id into referrer from public.aj_profiles where referral_code=ref_code;
  if referrer is not null and referrer<>new.id then insert into public.aj_referrals(referrer_id,referred_user_id,status) values(referrer,new.id,'pending') on conflict(referred_user_id) do nothing; end if;
 end if; return new;
end; $$;
create or replace function public.aj_confirm_referral() returns trigger language plpgsql security definer set search_path=public as $$
declare referrer uuid; confirmed_total integer; already_rewarded integer;
begin
 if old.email_confirmed_at is null and new.email_confirmed_at is not null then
  update public.aj_referrals set status='confirmed',confirmed_at=now() where referred_user_id=new.id and status='pending' returning referrer_id into referrer;
  if referrer is not null then
   select count(*) into confirmed_total from public.aj_referrals where referrer_id=referrer and status='confirmed';
   select coalesce(max(confirmed_count),0) into already_rewarded from public.aj_referral_rewards where referrer_id=referrer;
   while confirmed_total-already_rewarded>=5 loop
    already_rewarded:=already_rewarded+5;
    insert into public.aj_referral_rewards(referrer_id,confirmed_count) values(referrer,already_rewarded);
    update public.aj_subscriptions set ends_at=ends_at+interval '1 day',updated_at=now() where id=(select id from public.aj_subscriptions where user_id=referrer and status in ('active','trialing') and ends_at>now() order by created_at desc limit 1);
    if not found then insert into public.aj_subscriptions(user_id,plan_code,status,starts_at,ends_at) values(referrer,'referral_day','active',now(),now()+interval '1 day'); end if;
   end loop;
  end if;
 end if; return new;
end; $$;
drop trigger if exists aj_auth_user_confirmed_referral on auth.users;
create trigger aj_auth_user_confirmed_referral after update of email_confirmed_at on auth.users for each row execute procedure public.aj_confirm_referral();