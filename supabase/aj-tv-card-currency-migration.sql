-- AJ TV: store the actual currency and amount charged by JJuma.
-- Existing records remain UGX; new card checkouts store USD.
alter table public.aj_payments
  add column if not exists amount numeric(14,2),
  add column if not exists currency text not null default 'UGX',
  add column if not exists exchange_rate numeric(18,10);

update public.aj_payments
set amount = amount_ugx
where amount is null;

alter table public.aj_payments
  alter column amount set not null;

comment on column public.aj_payments.amount is 'Amount actually sent to JJuma, in the major unit of currency.';
comment on column public.aj_payments.currency is 'ISO 4217 currency actually charged by JJuma (UGX for mobile money, USD for international cards).';
comment on column public.aj_payments.exchange_rate is 'USD per UGX rate used when the payment was created; null for UGX payments.';
