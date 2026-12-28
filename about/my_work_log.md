# QuickBill — Member 2 Work Log

This file documents every step implemented by Member 2.
Updated after each step. For personal study only — not pushed to GitHub.

---

## Step 1 — Extend Dexie Schema

### What we did
Added 4 new tables to the local IndexedDB database so the app can store
customers, bills, payments, and stock outbox entries offline.

### Why
The original db.ts only had one table (items). The billing screen, ledger,
and sync engine all need their own tables. These tables are the foundation
everything else builds on.

### Files changed
- **src/db.ts** — main file for this step

### What changed in db.ts
- Added `available_qty` field to the existing `Item` type (needed for inventory screen)
- Renamed `dirty` to `not_synced` across all types and indexes (clearer naming)
- Added 4 new TypeScript types: `Customer`, `BillLine`, `Bill`, `Payment`, `StockOutboxEntry`
- Added 4 new Dexie tables: `customers`, `bills`, `payments`, `stockOutbox`
- Kept version(1) untouched — Dexie migration history is immutable
- Added version(2) with the new schema

- **src/Items.tsx** — minor fix
  - Changed `dirty: 1` to `not_synced: 1`
  - Added `available_qty: editing?.available_qty ?? 0` (new required field)

- **src/main.tsx** — minor addition
  - Added `db.open()` so IndexedDB opens immediately on app start,
    regardless of which screen is shown

### Key concepts used
- **Dexie versioning**: you never edit old versions, only add new ones. Dexie
  automatically migrates users from v1 to v2 on their next visit.
- **Indexed fields**: only fields listed in `.stores()` can be queried with
  `.where()`. Other fields are stored but not queryable.
- **not_synced flag**: 1 = local change not yet sent to Supabase, 0 = in sync.
  Every table except stockOutbox uses this pattern.
- **StockOutboxEntry has no not_synced**: presence in the table = pending,
  deletion = done. Simpler than a flag for a fire-and-forget job.

### Test
Open DevTools → Application → IndexedDB → quickbill-steps
Should show 5 object stores: items, customers, bills, payments, stockOutbox
Database version should be 20 (Dexie multiplies version by 10, so v2 = 20)

---

## Step 2 — Pull Sync (Download from Supabase)

### What we did
Created the sync engine's pull direction — fetching items and customers
from Supabase and saving them into Dexie when the app starts or comes online.

### Why
The app is offline-first. Data must exist in Dexie before the user can
work without internet. Pull sync populates the local database from the server.

### Files changed
- **src/data.ts** — refactored and extended
  - Moved Supabase client creation to module level (one shared client instead
    of creating a new one on every login)
  - Exported `supabase` client so sync.ts can import it
  - Added `userId()` helper — returns logged-in user UUID from localStorage
  - Added `localStorage.setItem('userId', data.user.id)` inside `login()`
    so userId() works after login

- **src/sync.ts** — new file
  - `pullSync()`: fetches items and customers from Supabase, upserts into Dexie
    with `not_synced: 0` (server data is always clean)
  - `registerOnlineListener()`: listens for the browser `online` event and
    triggers pullSync automatically
  - Uses `bulkPut()` to overwrite local rows with server rows (last write wins)

- **src/main.tsx** — updated
  - Imports and calls `registerOnlineListener()` once on app start
  - Calls `pullSync()` on page refresh if user is already logged in

- **src/App.tsx** — updated
  - Calls `pullSync()` right after a successful login

### Key concepts used
- **bulkPut**: Dexie method that inserts or overwrites multiple rows at once.
  More efficient than putting them one by one.
- **isSyncing flag**: prevents two sync runs from overlapping if the user
  comes online while a sync is already running.
- **online event**: browser fires this on `window` when connectivity returns.
  We use it to trigger sync automatically without the user doing anything.

### Test
1. Log in → check console for "[sync] pulled X items"
2. Check IndexedDB items table — rows should have not_synced: 0
3. Turn network off then on → console shows "[sync] back online"

---

## Step 3 — Push Sync (Upload to Supabase)

### What we did
Added the push direction to the sync engine — uploading local changes
to Supabase whenever the app comes back online.

### Why
The app creates bills, customers, and items offline. Those changes need
to reach Supabase so the other device (second phone on same shop account)
can see them too.

### Files changed
- **src/sync.ts** — extended with push functions

  New functions added:
  - `pushSync()`: pushes all dirty rows in correct order:
    items → customers → bills → payments → stock outbox
  - `fullSync()`: calls pullSync() then pushSync(). This is the main
    function called everywhere.
  - `pushItems()`: reads items where not_synced=1, strips available_qty
    and not_synced before uploading, marks not_synced=0 after success
  - `pushCustomers()`: same pattern as pushItems
  - `pushBills()`: uses ignoreDuplicates:true (bills are insert-only)
  - `pushPayments()`: uses ignoreDuplicates:true (payments are insert-only)
  - `drainStockOutbox()`: calls apply_stock_change RPC for each outbox entry,
    deletes the entry on success, leaves it on failure for retry

  Updated:
  - `registerOnlineListener()` now calls `fullSync()` instead of `pullSync()`

- **src/App.tsx** — updated
  - Changed `pullSync()` to `fullSync()` after login

- **src/main.tsx** — updated
  - Changed `pullSync()` to `fullSync()` on page refresh

### Key concepts used
- **Push order (items → customers → bills → payments)**: Supabase has foreign
  key constraints. A bill references customer_id. If the customer doesn't exist
  on the server yet, the bill insert will fail. Push order respects these dependencies.
- **ignoreDuplicates:true**: for insert-only tables (bills, payments). If a retry
  sends the same UUID twice, Supabase ignores the second without throwing an error.
- **ignoreDuplicates:false**: for items and customers. These can be edited, so a
  retry should overwrite the server with the latest local version.
- **Strip fields before upload**: `available_qty` and `not_synced` are local-only
  fields. They don't exist as writable columns in Supabase, so we remove them
  using destructuring before sending.
- **RPC idempotency**: apply_stock_change uses the entry's UUID as a key in the
  applied_requests table. Same UUID sent twice → second call does nothing.
  This prevents double-applying a restock on network retry.

### Test
1. Turn off internet
2. Add a new item in the app → IndexedDB shows not_synced: 1
3. Turn internet on → console shows "[sync] pushed 1 items"
4. Check Supabase table editor → item appears there
5. Check IndexedDB → not_synced is now 0

---

## Step 4 — Pending Sync Counter + Badging API

### What we did
Built a reactive counter that shows how many local changes are waiting
to be synced, displayed in the app header and on the app icon badge.

### Why
The FRD requires a visible "pending sync" count so the shopkeeper knows
their data hasn't reached the server yet. The Badging API shows the count
on the app icon even when the app is minimized.

### Files changed
- **src/usePendingCount.ts** — new file
  - `usePendingCount()` hook: uses `useLiveQuery` to count all rows where
    not_synced=1 across items, customers, bills, payments, plus all stockOutbox entries
  - `useEffect` watches the count and calls `navigator.setAppBadge(count)`
    when count > 0, `navigator.clearAppBadge()` when count = 0
  - Feature detection: checks `'setAppBadge' in navigator` before calling —
    iOS Safari and Firefox don't support it, this prevents crashes

- **src/App.tsx** — updated
  - Imports and calls `usePendingCount()`
  - Shows `⏳ X pending` badge in the header when count > 0
  - Badge has `aria-label` for screen reader accessibility

- **src/index.css** — updated
  - Added `.badge` style: yellow pill shape for the pending indicator

### Key concepts used
- **useLiveQuery**: Dexie React hook that re-runs the query and re-renders the
  component automatically whenever the underlying table data changes. No manual
  refresh needed.
- **Badging API**: Web API that puts a number on the app icon. Only works when
  the app is installed as a PWA. Not available on iOS Safari or Firefox —
  feature detection prevents errors.
- **Feature detection pattern**: always check if an API exists before using it.
  `if (!('setAppBadge' in navigator)) return` — this is the standard pattern
  for every device API in this project.

### Test
1. Turn off internet
2. Add an item → header shows "⏳ 1 pending"
3. Add another → "⏳ 2 pending"
4. Turn internet on → sync fires → counter disappears
5. On installed PWA → app icon shows the number badge

---

## Step 5 — Daily Summary Screen (/summary)

### What we did
Built a read-only screen that shows today's sales totals computed entirely
from local Dexie data — no network call needed.

### Why
The FRD requires: sales total, Cash/UPI/Credit split, top 5 items sold today.
This screen works fully offline because it only reads from Dexie.

### Files changed
- **src/Summary.tsx** — new file
  - Reads all bills from db.bills where created_at is today's date
  - Computes: total sales, cash total, upi total, credit total
  - Computes top 5 items by quantity sold (flattens all bill lines,
    groups by item_id, sorts by total quantity descending)
  - Shows a "No sales today" message when there are no bills

- **src/App.tsx** — updated
  - Imported Summary component
  - Added a tab bar with Bills / Items / Ledger / Summary navigation
  - Added `activeTab` state to switch between screens
  - Summary tab visible to all roles (owner and staff)

### Key concepts used
- **Client-side date filter**: bills are filtered by comparing
  created_at.startsWith(today) where today = new Date().toISOString().slice(0,10)
  e.g. "2024-12-20". This is fast and works offline.
- **Flattening bill lines**: each bill has a `lines` array. To find top items,
  we flatMap all bills into individual lines, then group by item_id and sum quantities.
- **All paise arithmetic**: totals are summed in paise, divided by 100 only
  at display time to avoid floating point errors.

---

## Step 6 — Inventory Screen (/inventory) + Summary Fix

### What we did
Built the owner-only inventory management screen and fixed the Summary route
which had been replaced by a placeholder after a merge conflict.

### Why
Staff are billing staff only — they create bills but never manage stock.
Only the owner can see stock levels and trigger restocks. The Summary screen
was accidentally replaced with a placeholder during a merge and needed rewiring.

### Files changed
- **src/screens/Inventory.tsx** — new file
  - Shows all items with current available_qty from Dexie
  - Highlights items with stock ≤ 5 in red with a low stock warning card
  - Owner can select any item and submit a restock (add) or correction (remove)
  - On submit, writes a UUID-stamped entry to db.stockOutbox — does NOT write
    available_qty directly (server trigger manages that)
  - Shows a "Pending" column in the table for outbox entries not yet synced
  - Staff cannot reach this screen — OwnerOnly guard in App.tsx redirects to /bill/new

- **src/App.tsx** — updated
  - Added import and route for Inventory at /inventory
  - Added import for Summary and wired it to /summary (replacing the placeholder)
  - Replaced the OwnerItems inline component with a reusable OwnerOnly wrapper
    used by both /items and /inventory routes

- **src/components/Layout.tsx** — updated
  - Added "Stock" NavLink to bottom nav, visible to owner only
  - Reordered nav: Bill, Ledger, Summary (all roles) | Items, Stock (owner only)

### Key concepts used
- **stockOutbox pattern**: the owner taps "Save" → a row is added to stockOutbox
  with a fresh UUID as the idempotency key. The sync engine (drainStockOutbox in
  sync.ts) picks it up and calls apply_stock_change RPC. On success the row is
  deleted. On failure it stays for retry.
- **Pending column**: reads all stockOutbox entries and builds a Map of
  item_id → pending quantity. This shows the owner what changes are waiting
  to reach the server even before sync runs.
- **Low stock threshold**: ≤ 5 units triggers a warning. The number is a
  simple client-side check on available_qty from Dexie (which was last updated
  by pull sync from Supabase).
- **OwnerOnly guard**: a small wrapper component in App.tsx that checks
  localStorage role and redirects staff away from owner-only routes.

### Test
1. Log in as owner → bottom nav shows Items and Stock tabs
2. Log in as staff → Items and Stock tabs not visible, /inventory redirects to /bill/new
3. As owner, go to Stock → see all items with quantities
4. Turn network off → tap Update on an item → enter qty → Save
5. Check IndexedDB → stockOutbox has the entry
6. Turn network on → sync fires → entry disappears from stockOutbox
7. Check Supabase items table → available_qty updated

---

## Extra — useAutoSync (Immediate push after any write)

### What we did
Created a React hook that watches the dirty row count and automatically
triggers a push sync 500ms after any local write, without waiting for
a page refresh or reconnect event.

### Why
Without this, a bill created while online would sit in Dexie with not_synced=1
and show the pending badge even though the network is available. The user
would need to refresh to trigger a sync. useAutoSync fixes this.

### Files changed
- **src/useAutoSync.ts** — new file
  - `useAutoSync()`: uses `useLiveQuery` to watch total dirty count across all tables
  - When count goes above 0 and navigator.onLine is true, starts a 500ms debounce timer
  - After debounce fires, calls `triggerPush()`
  - Debounce prevents hammering the server when multiple rows are written in quick succession

- **src/App.tsx** — updated
  - Calls `useAutoSync()` at the top of the App component so it runs globally

### Test
1. Log in and stay online
2. Create a new bill → pending badge appears briefly then disappears
3. No manual refresh needed

---

## Extra — bootstrap() (Network-first on page load)

### What we did
Wrapped the React render in an async bootstrap function that pulls fresh
data from Supabase before showing the app, if the network is available.

### Why
Without this, refreshing the page would show stale Dexie data until the
online event fired. The bootstrap ensures the user always sees the latest
server data on load when online.

### Files changed
- **src/main.tsx** — updated
  - Wrapped `ReactDOM.createRoot(...).render(...)` in an async `bootstrap()` function
  - If online and logged in: shows a loading screen, awaits `pullSync()`, then renders
  - If offline or not logged in: renders immediately from Dexie

### Test
1. Make a change on another device
2. Refresh this device → data updates immediately without waiting

---

## Step 7a — Update Prompt

### What we did
Added a banner that appears when a new version of the app is deployed,
letting the user choose to update immediately or dismiss it.

### Why
vite-plugin-pwa with registerType:'autoUpdate' silently updates the service
worker, which can confuse users when the app suddenly changes. With 'prompt',
the update waits for user confirmation. This is the correct UX for a production app.

### Files changed
- **src/components/UpdatePrompt.tsx** — new file
  - Uses `useRegisterSW` from `vite-plugin-pwa/react` to detect a waiting SW
  - Only shows the banner when `servedBySW` is true (i.e. the app is running
    under a service worker, not a plain browser tab on localhost)
  - "Update now" button calls `updateServiceWorker(true)` then reloads
  - "Later" button dismisses the banner without updating

- **src/vite-pwa.d.ts** — new file
  - Type reference for vite-plugin-pwa/react so TypeScript recognises `useRegisterSW`

- **vite.config.ts** — updated
  - Changed `registerType` from `'autoUpdate'` to `'prompt'`

- **src/components/Layout.tsx** — updated
  - Renders `<UpdatePrompt />` at the top of the layout

- **src/index.css** — updated
  - Added `.update-banner` styles: fixed bottom bar, green background, flex layout

### Key concepts used
- **servedBySW check**: `!!navigator.serviceWorker?.controller` — true only when
  a SW is actually controlling the page. Prevents the banner from firing on a
  hard refresh where the SW is re-registering.
- **registerType:'prompt'**: the SW installs silently but waits before activating.
  `updateServiceWorker(true)` sends `SKIP_WAITING` to the waiting SW, then the
  page reloads to pick up the new version.

### Test
1. `npm run build && npm run preview`
2. Open the app — no banner (no waiting SW yet)
3. Make a code change, rebuild, while keeping the preview tab open
4. Open a second tab to the same preview URL → go back to first tab
5. Banner should appear: "A new version is available"

---

## Step 7b — Persistent Storage

### What we did
Added a silent call to `navigator.storage.persist()` inside `login()`.

### Why
Browsers can evict IndexedDB data under storage pressure (low disk space).
Calling persist() asks the browser to protect this origin's storage from
eviction. For an offline-first billing app, losing IndexedDB data would
mean losing unsynced bills — unacceptable.

### Files changed
- **src/data.ts** — updated
  - Added `navigator.storage?.persist?.().catch(() => {})` at the end of `login()`
  - Optional chaining handles browsers that don't support the Storage API (older iOS)
  - `.catch(() => {})` silences any rejection — the user never sees an error

### Test
DevTools → Application → Storage → after login, "Persistent" checkbox should be ticked.

---

## Step 7c — Notifications

### What we did
Added local notifications for two events: sync completed and stock updated.
Also requests notification permission silently after login.

### Why
The FRD requires push notification support. Since this app has no server
sending pushes (no events that happen without the user's action), we use
local notifications — fired directly from the app code — for real events:
sync completing and stock being adjusted.

### Files changed
- **src/notify.ts** — new file
  - `requestNotificationPermission()`: asks once after login, skips if already
    granted or denied, safe on iOS Safari (feature detection)
  - `showNotification()`: shows via SW registration when available (required on
    Android), falls back to `new Notification()` on desktop
  - `notifySyncComplete()`: "QuickBill synced ✓" — fires when pending count drops to 0
  - `notifyStockUpdated()`: "Stock restocked/corrected" — fires after a stock
    adjustment is saved to the outbox

- **src/data.ts** — updated
  - `login()` now calls `requestNotificationPermission()` after setting localStorage

- **src/sync.ts** — updated
  - `triggerPush()`: counts dirty rows before and after pushSync, fires
    `notifySyncComplete()` when count drops to 0
  - `triggerFull()`: same logic for the reconnect path (online event)
  - `registerOnlineListener()`: now calls `triggerFull()` instead of `fullSync()`
    so the notification fires on reconnect too

- **src/screens/Items.tsx** — updated
  - `saveEdit()`: fires `notifyStockUpdated()` after adding a stock outbox entry

### Test
1. Log in → browser shows notification permission prompt → grant it
2. Edit an item stock → "Stock restocked" notification appears immediately
3. Go offline → create a bill → come back online
4. "QuickBill synced ✓" notification appears within 1-2 seconds

---

## Step 8 — Manifest Screenshots

### What we did
Added two screenshots to the web app manifest so the browser shows a
preview carousel in the install dialog.

### Why
The FRD requires "Manifest screenshots and description (richer install dialog)"
under common requirements. Chrome shows the carousel on HTTPS installs.

### Files changed
- **public/screenshot-1.png** — new file (1920×1080 desktop screenshot)
- **public/screenshot-2.png** — new file (1920×1080 desktop screenshot)
- **vite.config.ts** — updated
  - Added `screenshots` array to the manifest with both images,
    `form_factor: 'wide'`, and descriptive labels

### Test
Deploy to Vercel → visit the HTTPS URL → install prompt shows screenshot carousel.
On localhost the carousel does not appear (Chrome requires HTTPS for this feature).

---

## Step 9 — CSV Export

### What we did
Added an "Export CSV" button to the Daily Summary screen that downloads
today's bills as a spreadsheet-ready CSV file.

### Why
The FRD lists CSV export as a stretch goal: "CSV export for the accountant."
The file is built entirely from local Dexie data — no network call needed.

### Files changed
- **src/screens/Summary.tsx** — updated
  - Added `exportCSV(bills, date)` function above the component
  - Builds CSV rows: one row per bill line, columns are Bill ID, Time,
    Payment Mode, Item, Qty, Unit, Price, Line Total, Discount, Bill Total
  - Wraps item names in quotes and escapes internal quotes (handles names
    like `"Basmati" Rice` correctly)
  - Creates a Blob, triggers download via a temporary `<a>` element,
    revokes the object URL immediately after
  - Added "⬇ Export CSV" button in the page header next to the date
  - Shows an alert if there are no bills today (prevents empty file download)

### Test
1. Create some bills for today
2. Go to Summary → click "⬇ Export CSV"
3. File named `quickbill-YYYY-MM-DD.csv` downloads
4. Open in Excel or Google Sheets — each row is one item line from a bill

---

## Extra — Login loading screen (replace success modal)

### What we did
Replaced the "Sign-in successful" modal (which required the user to click Continue)
with a full-screen loading overlay that auto-navigates after sync completes.

### Why
The modal was an unnecessary extra step. The loading screen communicates the same
information ("syncing your data") while navigating automatically, giving a smoother UX.

### Files changed
- **src/screens/Login.tsx** — updated
  - Renamed `signedIn` state to `loading`
  - After successful login, sets `loading=true` immediately (shows overlay)
  - Calls `fullSync()` in the background, navigates to home when it finishes
  - Sign in button disabled while loading to prevent double-submit
  - Overlay shows ⏳ "Signing in… / Syncing your shop data"

---

## Extra — WhatsApp payment reminder

### What we did
Added a "Send WhatsApp reminder" button to the Ledger screen and a "Remind"
column to the Customers table. Tapping opens WhatsApp with a pre-filled
payment reminder message including store visit and UPI payment instructions.

### Why
FRD stretch goal: "WhatsApp payment reminder link." Useful for the shopkeeper
to remind credit customers to pay without manually typing a message.

### Files changed
- **src/whatsapp.ts** — new file
  - `whatsappReminderUrl(phone, name, balancePaise)`: builds `wa.me` deep link
  - Reads `upiPhones` from localStorage (set by Settings page) and includes
    all UPI numbers in the message
  - Two message variants: with UPI numbers (lists each) and without (generic)
  - Adds India country code (91) prefix automatically

- **src/screens/Ledger.tsx** — updated
  - Imports `whatsappReminderUrl` from shared utility
  - Shows green 💬 "Send WhatsApp reminder" button when balance > 0 and
    customer has a phone number

- **src/screens/Customers.tsx** — updated
  - Added "Reminder" column to the customers table
  - Shows green 💬 "Remind" button for customers with balance > 0 and phone

---

## Extra — Settings page

### What we did
Created an owner-only Settings screen at `/settings` with two sections:
UPI payment numbers and local storage info.

### Why
FRD requires "show usage in Settings" for persistent storage. Also needed
a place for the owner to configure UPI numbers used in WhatsApp reminders.

### SQL added
```sql
ALTER TABLE shops ADD COLUMN IF NOT EXISTS upi_phones jsonb DEFAULT '[]'::jsonb;
GRANT UPDATE (upi_phones) ON shops TO authenticated;
CREATE POLICY "Owner can update their shop" ON shops FOR UPDATE TO authenticated ...
CREATE POLICY "Members can read their shop" ON shops FOR SELECT TO authenticated ...
```

### Files changed
- **src/screens/Settings.tsx** — new file
  - **UPI payment numbers**: owner adds multiple label+phone entries, saved
    to `shops.upi_phones` in Supabase and cached in `localStorage('upiPhones')`
  - **Storage info**: shows used/quota/persistent status using Storage API
  - Form supports add row / remove row pattern, validates 10-digit phones

- **src/App.tsx** — updated
  - Added `/settings` route wrapped in `OwnerOnly`

- **src/components/Layout.tsx** — updated
  - Added ⚙️ Settings link to owner nav

### Test
1. Log in as owner → Settings → add UPI numbers → Save
2. Check Supabase shops table → upi_phones column updated
3. Go to Ledger → send reminder → WhatsApp message includes UPI numbers
4. Storage info card shows used/available/persistent

---

## Extra — Staff management page

### What we did
Created an owner-only Staff screen at `/staff` for managing shop members.
Supports listing, adding (via Edge Function), editing display name,
removing staff, and resetting staff passwords.

### Why
The owner needs to control who has access to the shop. Staff accounts
are Supabase Auth users — creation and password reset require service_role
key which cannot go in the frontend, hence Edge Functions.

### SQL added
```sql
CREATE FUNCTION get_shop_members(p_shop_id uuid) RETURNS TABLE(...) ...
CREATE POLICY "Owner can remove staff" ON shop_members FOR DELETE ...
GRANT DELETE ON shop_members TO authenticated;
GRANT INSERT ON shop_members TO service_role;
```

### Supabase Edge Functions created
- **add-staff**: creates auth user + adds to shop_members as staff
- **reset-staff-password**: owner resets a staff member's password

### Files changed
- **src/screens/Staff.tsx** — new file
  - Owner card with avatar initial
  - Staff table: name, email, joined date, Edit + Remove buttons
  - "+ Add staff" panel: name, email, password → calls `add-staff` Edge Function
  - Edit modal: change display name + optional new password → calls
    `reset-staff-password` Edge Function if password provided
  - Remove modal: confirmation → deletes from `shop_members` (access revoked,
    account not deleted)

- **src/App.tsx** — updated
  - Added `/staff` route wrapped in `OwnerOnly`

- **src/components/Layout.tsx** — updated
  - Added 👥 Staff link to owner nav

### Test
1. Log in as owner → Staff page
2. Click "+ Add staff" → create new account → appears in list
3. Click Edit → change name or reset password → save
4. Click Remove → confirm → staff loses shop access immediately

---

## Extra — Forgot password + Change password + Reset password page

### What we did
Implemented three password management flows:
1. **Forgot password** on Login page (self-service, any user)
2. **Change password** in the profile dropdown (logged-in users)
3. **Reset password page** (`/reset-password`) that handles Supabase email links

### Why
Users need to be able to recover and change their passwords. Supabase provides
`resetPasswordForEmail()` for email-based recovery and `updateUser()` for
in-app changes — both are safe to call from the frontend.

### Files changed
- **src/screens/Login.tsx** — updated
  - Added "Forgot password?" link below Sign in button
  - Modal: enter email → calls `supabase.auth.resetPasswordForEmail()` →
    Supabase sends reset link → shows "✓ Reset link sent" confirmation
  - `redirectTo` points to `/reset-password` on the current origin

- **src/screens/ResetPassword.tsx** — new file
  - Listens for `PASSWORD_RECOVERY` auth event (fired when reset token is valid)
  - Shows new password + confirm fields
  - Calls `supabase.auth.updateUser({ password })` on submit
  - Redirects to `/login` on success

- **src/components/Header.tsx** — updated
  - Added "Change password" option in the profile dropdown
  - Modal: current password + new password + confirm
  - Re-authenticates with current password first (security check)
  - Then calls `supabase.auth.updateUser({ password: newPassword })`

- **src/App.tsx** — updated
  - Added `/reset-password` route (outside Layout, no auth required)

### Supabase config required
In Supabase → Authentication → URL Configuration:
- Site URL: your Vercel URL
- Redirect URLs: add `https://your-vercel-url/reset-password` and
  `http://localhost:5173/reset-password`

### Test
1. Log out → Login page → "Forgot password?" → enter email → check inbox
2. Click reset link (app must be running) → `/reset-password` → set new password
3. Log in → 👤 dropdown → "Change password" → enter current + new password
