-- AJ TV payment verification lock state. The API atomically claims a paid transaction
-- as processing before inserting its subscription, then marks it verified.
alter table public.aj_payments drop constraint if exists aj_payments_status_check;
alter table public.aj_payments add constraint aj_payments_status_check
  check (status = any (array['pending'::text,'review_required'::text,'processing'::text,'verified'::text,'failed'::text,'refunded'::text]));
