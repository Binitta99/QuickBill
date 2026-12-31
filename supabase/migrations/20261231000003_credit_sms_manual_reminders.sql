create table if not exists public.credit_sms_manual_reminders (
  customer_id uuid not null references public.customers(id) on delete cascade,
  anchor_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts integer not null default 1,
  last_attempt_at timestamptz not null default now(),
  sent_at timestamptz,
  provider_message_id text,
  error_message text,
  primary key (customer_id, anchor_at)
);

alter table public.credit_sms_manual_reminders enable row level security;
revoke all on public.credit_sms_manual_reminders from public, anon, authenticated;
grant all on public.credit_sms_manual_reminders to service_role;

create or replace function public.claim_credit_sms_manual_reminder(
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
  insert into public.credit_sms_manual_reminders as reminder (customer_id, anchor_at)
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

revoke all on function public.claim_credit_sms_manual_reminder(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_credit_sms_manual_reminder(uuid, timestamptz) to service_role;
