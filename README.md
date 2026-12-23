# QuickBill

QuickBill is the clean starter for an offline-first shop billing PWA. It reuses the previous project's React, Vite, TypeScript, Tailwind, Workbox, Vercel, and Supabase CLI setup.

The previous app's screens, client-side features, database schema, migrations, and Edge Functions have been removed. The current screen is a starter placeholder; billing, item, customer, and sync workflows are not implemented yet. The local `.env` was left untouched.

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

The Supabase CLI configuration is retained for reuse. QuickBill's data model and sync behavior will be added in a later build step; no old database scripts should be applied to a QuickBill database.
