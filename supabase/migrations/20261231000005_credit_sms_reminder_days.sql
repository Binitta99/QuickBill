alter table public.shops
  add column if not exists sms_reminder_days integer not null default 30;

alter table public.shops
  drop constraint if exists shops_sms_reminder_days_check,
  add constraint shops_sms_reminder_days_check
    check (sms_reminder_days between 1 and 365);

grant update (sms_reminder_days) on public.shops to authenticated;

drop function if exists public.credit_sms_reminder_candidates();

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
    select sm.shop_id,
           b.customer_id,
           sum(b.total) as total_credit,
           min(b.created_at) as oldest_credit_at
    from public.bills b
    join public.shop_members sm on sm.user_id = b.created_by
    where b.payment_mode = 'credit' and b.customer_id is not null
    group by sm.shop_id, b.customer_id
  ),
  repayment_totals as (
    select sm.shop_id,
           r.customer_id,
           sum(r.amount) as total_repaid,
           max(r.created_at) as last_repayment_at
    from public.repayments r
    join public.shop_members sm on sm.user_id = r.created_by
    group by sm.shop_id, r.customer_id
  )
  select c.id,
         c.name,
         c.phone,
         s.name,
         ct.total_credit - coalesce(rt.total_repaid, 0),
         coalesce(rt.last_repayment_at, ct.oldest_credit_at)
  from credit_totals ct
  join public.customers c on c.id = ct.customer_id
  join public.shops s on s.id = ct.shop_id
  left join repayment_totals rt
    on rt.shop_id = ct.shop_id and rt.customer_id = ct.customer_id
  where c.sms_reminder_consent is true
    and nullif(btrim(c.phone), '') is not null
    and ct.total_credit - coalesce(rt.total_repaid, 0) > 0
    and coalesce(rt.last_repayment_at, ct.oldest_credit_at)
      <= now() - make_interval(days => s.sms_reminder_days)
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
