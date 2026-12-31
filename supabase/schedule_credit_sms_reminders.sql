-- Replace the secret placeholder in the SQL Editor, then run this once.
select vault.create_secret(
  'https://qwqnnetkmyhormkvscje.supabase.co',
  'quickbill_supabase_url'
);

select vault.create_secret(
  '<same rotated value configured as CRON_SECRET>',
  'quickbill_credit_sms_cron_secret'
);

select cron.schedule(
  'credit-sms-reminders-daily',
  '0 4 * * *',
  $job$
    select net.http_post(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'quickbill_supabase_url'
      ) || '/functions/v1/credit-sms-reminders',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-quickbill-cron-secret', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'quickbill_credit_sms_cron_secret'
        )
      ),
      body := '{}'::jsonb
    );
  $job$
);
