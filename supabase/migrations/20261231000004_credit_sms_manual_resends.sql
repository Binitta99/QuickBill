alter table public.credit_sms_manual_reminders
  add column if not exists request_id uuid;

update public.credit_sms_manual_reminders
set request_id = gen_random_uuid()
where request_id is null;

alter table public.credit_sms_manual_reminders
  alter column request_id set default gen_random_uuid(),
  alter column request_id set not null,
  drop constraint if exists credit_sms_manual_reminders_pkey,
  add constraint credit_sms_manual_reminders_pkey primary key (request_id);

create index if not exists credit_sms_manual_reminders_customer_anchor_idx
  on public.credit_sms_manual_reminders (customer_id, anchor_at);

drop function if exists public.claim_credit_sms_manual_reminder(uuid, timestamptz);

create function public.claim_credit_sms_manual_reminder(
  p_request_id uuid,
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
  insert into public.credit_sms_manual_reminders (request_id, customer_id, anchor_at)
  values (p_request_id, p_customer_id, p_anchor_at)
  on conflict (request_id) do nothing
  returning true into claimed;

  return coalesce(claimed, false);
end;
$$;

revoke all on function public.claim_credit_sms_manual_reminder(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_credit_sms_manual_reminder(uuid, uuid, timestamptz) to service_role;
