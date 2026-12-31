alter table public.credit_sms_reminders
  drop constraint if exists credit_sms_reminders_status_check;

update public.credit_sms_reminders
set status = 'pending'
where status = 'sending';

alter table public.credit_sms_reminders
  alter column status set default 'pending',
  add constraint credit_sms_reminders_status_check
    check (status in ('pending', 'sent', 'failed'));
