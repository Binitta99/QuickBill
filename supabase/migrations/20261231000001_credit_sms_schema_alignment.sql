alter table public.customers
  add column if not exists sms_reminder_consent boolean not null default false;

create table if not exists public.credit_sms_reminders (
  customer_id uuid not null references public.customers(id) on delete cascade,
  anchor_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts integer not null default 1,
  last_attempt_at timestamptz not null default now(),
  sent_at timestamptz,
  provider_message_id text,
  error_message text
);

alter table public.credit_sms_reminders
  drop column if exists shop_id,
  add column if not exists attempts integer not null default 1,
  add column if not exists last_attempt_at timestamptz not null default now();

create unique index if not exists credit_sms_reminders_customer_anchor_uidx
  on public.credit_sms_reminders (customer_id, anchor_at);

alter table public.credit_sms_reminders enable row level security;
revoke all on public.credit_sms_reminders from public, anon, authenticated;
grant all on public.credit_sms_reminders to service_role;

drop function if exists public.credit_sms_reminder_candidates();
drop function if exists public.claim_credit_sms_reminder(uuid, uuid, timestamptz);
drop function if exists public.claim_credit_sms_reminder(uuid, timestamptz);

create function public.credit_sms_reminder_candidates()
returns table (
  customer_id uuid,
  customer_name text,
  customer_phone text,
  shop_name text,
  balance numeric,
  anchor_at timestamptz
)
language sql
security definer
set search_path = public, pg_temp
as $$
  with credit_totals as (
    select b.customer_id,
           sum(b.total) as total_credit,
           min(b.created_at) as oldest_credit_at
    from public.bills b
    where b.payment_mode = 'credit' and b.customer_id is not null
    group by b.customer_id
  ),
  repayment_totals as (
    select r.customer_id,
           sum(r.amount) as total_repaid,
           max(r.created_at) as last_repayment_at
    from public.repayments r
    group by r.customer_id
  )
  select c.id,
         c.name,
         c.phone,
         'our shop'::text,
         ct.total_credit - coalesce(rt.total_repaid, 0),
         coalesce(rt.last_repayment_at, ct.oldest_credit_at)
  from public.customers c
  join credit_totals ct on ct.customer_id = c.id
  left join repayment_totals rt on rt.customer_id = c.id
  where c.sms_reminder_consent is true
    and nullif(btrim(c.phone), '') is not null
    and ct.total_credit - coalesce(rt.total_repaid, 0) > 0
    and coalesce(rt.last_repayment_at, ct.oldest_credit_at) <= now() - interval '30 days'
    and not exists (
      select 1
      from public.credit_sms_reminders sent
      where sent.customer_id = c.id
        and sent.anchor_at = coalesce(rt.last_repayment_at, ct.oldest_credit_at)
        and sent.status = 'sent'
    )
  order by coalesce(rt.last_repayment_at, ct.oldest_credit_at);
$$;

revoke all on function public.credit_sms_reminder_candidates() from public, anon, authenticated;
grant execute on function public.credit_sms_reminder_candidates() to service_role;

create function public.claim_credit_sms_reminder(
  p_customer_id uuid,
  p_anchor_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claimed boolean;
begin
  insert into public.credit_sms_reminders as reminder (customer_id, anchor_at)
  values (p_customer_id, p_anchor_at)
  on conflict (customer_id, anchor_at)
  do update set
    status = 'pending',
    attempts = reminder.attempts + 1,
    last_attempt_at = now(),
    error_message = null
  where reminder.status = 'failed'
     or (reminder.status = 'pending' and reminder.last_attempt_at < now() - interval '1 hour')
  returning true into claimed;

  return coalesce(claimed, false);
end;
$$;

revoke all on function public.claim_credit_sms_reminder(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_credit_sms_reminder(uuid, timestamptz) to service_role;
