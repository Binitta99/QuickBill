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
