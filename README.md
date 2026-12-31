# QuickBill

QuickBill is an offline-first shop billing PWA built with React, Vite, TypeScript, Tailwind, Workbox, and Supabase. It includes billing, inventory, customer, ledger, and data-sync workflows.

## Run locally

```sh
npm install
npm run dev
```

## Supabase client setup

Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from your Supabase project's API settings. Use only the public anon/publishable key in frontend variables; never put a service-role or secret key in a `VITE_` variable. Restart Vite after changing `.env`.

## Verify the PWA

```sh
npm run build
npm run preview
```

Open the preview on `localhost` or deploy to HTTPS to test installation. The web app manifest is generated from `vite.config.ts`; it keeps the installable standalone display, app-shell precaching, automatic updates, and shortcuts for New bill, Items, and Customer ledger. The service worker is not active in Vite development mode.

Apply database changes from `supabase/migrations`. The SQL files under `about/` are historical reference material and are not the current schema.

## Automatic credit SMS reminders

The daily Supabase Edge Function sends one SMS per eligible customer when the
owner has enabled reminders, the customer still has an outstanding credit
balance, and the shop's configured reminder day limit has passed since the
latest repayment. The limit defaults to 30 days and can be set from 1 to 365
in Settings > Shop. For customers with no repayment history, the timer starts
from their oldest credit bill. A later repayment starts a new reminder period.
The owner can enable or disable reminders per customer on the Customers screen.

Set up the server before deploying the app version that reads the consent field:

1. Apply the migrations in `supabase/migrations` in timestamp order. If you
   already applied the earlier SMS migration, also run
   `20261231000001_credit_sms_schema_alignment.sql` and
   `20261231000002_credit_sms_status_alignment.sql`; they align the SMS table
   and status values with QuickBill's database.
2. In Twilio, configure a Messaging Service and an SMS Content template approved
   for the destination country. The template must use `{{1}}` for customer name,
   `{{2}}` for shop name, and `{{3}}` for the outstanding amount. For India,
   complete the required sender-ID and DLT registration for the account and
   template. Twilio documents India SMS as one-way, so customers cannot opt out
   by replying STOP; turn off their consent on the Customers screen if they ask
   not to receive reminders.
3. Deploy the function and configure its secrets. Use a strong random value for
   the cron secret; do not put any of these values in frontend `VITE_` variables:

   ```sh
   supabase functions deploy credit-sms-reminders
   supabase secrets set TWILIO_SID=replace-with-account-sid TWILIO_TOKEN=replace-with-auth-token TWILIO_MESSAGING_SERVICE_SID=replace-with-messaging-service-sid TWILIO_CONTENT_SID=replace-with-content-sid CRON_SECRET=replace-with-a-strong-random-secret
   ```

   Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to the
   function automatically. The function accepts `TWILIO_SID`, `TWILIO_TOKEN`,
   and `CRON_SECRET` as aliases. `TWILIO_FROM` is not used; the configured
   Messaging Service and approved Content SID determine the sender and message.
4. Enable `pg_cron` and `pg_net` in Supabase, replace the two placeholders in
   `supabase/schedule_credit_sms_reminders.sql`, and run that file once in the
   SQL Editor. It schedules the function for 09:30 India Standard Time daily.
5. Deploy the app. Reminders default to off. An owner can enable them per
   customer on the Customers screen. Follow applicable messaging rules and
   Twilio's sender/template requirements.
6. To send an immediate test or customer reminder, run
   `20261231000003_credit_sms_manual_reminders.sql` in Supabase SQL Editor,
   then deploy the authenticated function from the project folder:

   ```sh
   supabase functions deploy send-credit-reminder-now
   ```

   Deploy the app afterward. An owner can use **Remind now** beside an
   enabled customer's reminder toggle. This bypasses only the 30-day wait;
   the customer must still have a phone number and outstanding credit. Manual
   sends are logged separately from scheduled reminders, so they do not
   change the automatic reminder schedule. Each confirmed click can send
   another SMS, with duplicate processing prevented for the same request.
   The button asks for confirmation before sending and uses the existing
   Twilio secrets.

### Test Twilio delivery

Create an approved SMS Content template that says it is only a test and no
payment is due, then use its Content SID and the configured Messaging Service
SID. From the project folder, run `.\scripts\test-twilio-sms.ps1`; it prompts
securely for the Auth Token and the two recipient numbers. Only test numbers
you own or have permission to message. A successful response means Twilio
accepted the messages; check Twilio Monitor > Logs > Messaging for delivery
status.
