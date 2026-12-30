-- AJ TV outage-only paid subscription recovery.
alter table public.aj_subscriptions
  add column if not exists payment_id uuid references public.aj_payments(id) on delete set null;
with candidates as (
  select s.id as subscription_id, p.id as payment_id,
         row_number() over (partition by s.id order by abs(extract(epoch from (p.created_at-s.created_at))),p.created_at desc) as subscription_rank,
         row_number() over (partition by p.id order by abs(extract(epoch from (p.created_at-s.created_at))),s.created_at desc) as payment_rank
  from public.aj_subscriptions s join public.aj_payments p
    on p.user_id=s.user_id and p.plan_code=s.plan_code and p.status='verified'
   and abs(extract(epoch from (p.created_at-s.created_at)))<=600
  where s.payment_id is null
)
update public.aj_subscriptions s set payment_id=c.payment_id
from candidates c where c.subscription_id=s.id and c.subscription_rank=1 and c.payment_rank=1;
create unique index if not exists aj_subscriptions_payment_id_uidx on public.aj_subscriptions(payment_id) where payment_id is not null;
create table if not exists public.aj_service_outages (
 id uuid primary key default gen_random_uuid(), title text not null default 'AJ TV service interruption',
 details text not null default '', status text not null default 'active' check(status in ('active','resolved')),
 recovery_enabled boolean not null default true, starts_at timestamptz not null default now(), ends_at timestamptz,
 created_at timestamptz not null default now(), resolved_at timestamptz, created_by text not null default 'owner', resolved_by text
);
create index if not exists aj_service_outages_status_idx on public.aj_service_outages(status,starts_at desc);
create table if not exists public.aj_outage_recovery_claims (
 id uuid primary key default gen_random_uuid(), outage_id uuid not null references public.aj_service_outages(id) on delete restrict,
 user_id uuid not null references auth.users(id) on delete cascade, subscription_id uuid not null references public.aj_subscriptions(id) on delete restrict,
 payment_id uuid not null references public.aj_payments(id) on delete restrict, days_restored integer not null check(days_restored>0),
 previous_ends_at timestamptz not null, new_ends_at timestamptz not null, created_at timestamptz not null default now(),
 unique(user_id,outage_id)
);
create index if not exists aj_outage_recovery_claims_user_idx on public.aj_outage_recovery_claims(user_id,created_at desc);
alter table public.aj_service_outages enable row level security;
alter table public.aj_outage_recovery_claims enable row level security;
revoke all on public.aj_service_outages from anon,authenticated;
revoke all on public.aj_outage_recovery_claims from anon,authenticated;
grant all on public.aj_service_outages to service_role;
grant all on public.aj_outage_recovery_claims to service_role;
create or replace function public.aj_claim_outage_recovery(p_user_id uuid,p_outage_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare outage_row public.aj_service_outages%rowtype; sub_row public.aj_subscriptions%rowtype;
 overlap_start timestamptz; overlap_end timestamptz; restored_days integer; next_ends_at timestamptz; claim_id uuid;
begin
 select * into outage_row from public.aj_service_outages where id=p_outage_id and status='resolved' and recovery_enabled and ends_at is not null for share;
 if not found then return jsonb_build_object('ok',false,'reason','outage_unavailable'); end if;
 if exists(select 1 from public.aj_outage_recovery_claims where user_id=p_user_id and outage_id=p_outage_id) then return jsonb_build_object('ok',false,'reason','already_claimed'); end if;
 select s.* into sub_row from public.aj_subscriptions s join public.aj_payments p on p.id=s.payment_id and p.user_id=s.user_id and p.status='verified'
 where s.user_id=p_user_id and s.status in ('active','expired') and s.ends_at is not null and s.starts_at<outage_row.ends_at and s.ends_at>outage_row.starts_at
 order by s.created_at desc limit 1 for update of s;
 if not found then return jsonb_build_object('ok',false,'reason','no_eligible_paid_subscription'); end if;
 overlap_start:=greatest(sub_row.starts_at,outage_row.starts_at); overlap_end:=least(sub_row.ends_at,outage_row.ends_at);
 if overlap_end<=overlap_start then return jsonb_build_object('ok',false,'reason','no_overlap'); end if;
 restored_days:=greatest(1,ceil(extract(epoch from (overlap_end-overlap_start))/86400.0)::integer);
 next_ends_at:=sub_row.ends_at+make_interval(days=>restored_days);
 insert into public.aj_outage_recovery_claims(outage_id,user_id,subscription_id,payment_id,days_restored,previous_ends_at,new_ends_at)
 values(outage_row.id,p_user_id,sub_row.id,sub_row.payment_id,restored_days,sub_row.ends_at,next_ends_at)
 on conflict(user_id,outage_id) do nothing returning id into claim_id;
 if claim_id is null then return jsonb_build_object('ok',false,'reason','already_claimed'); end if;
 update public.aj_subscriptions set ends_at=next_ends_at,status=case when next_ends_at>now() then 'active' else 'expired' end,updated_at=now() where id=sub_row.id;
 return jsonb_build_object('ok',true,'claim_id',claim_id,'days_restored',restored_days,'new_ends_at',next_ends_at);
end;
$$;
revoke all on function public.aj_claim_outage_recovery(uuid,uuid) from public,anon,authenticated;
grant execute on function public.aj_claim_outage_recovery(uuid,uuid) to service_role;
