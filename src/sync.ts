import { supabase, shopId } from './data'
import { db } from './db'
import { notifySyncComplete } from './notify'

let isSyncing = false

// ── Main entry points ─────────────────────────────────────────────────────────

// Pull: download items, customers, bills and payments from Supabase into Dexie.
// Runs after login and when the browser comes back online.
export async function pullSync() {
  const shop = shopId()
  if (!shop) return
  if (isSyncing) return
  isSyncing = true

  try {
    await pullItems(shop)
    await pullCustomers(shop)
    await pullBills(shop)
    await pullPayments(shop)
  } finally {
    isSyncing = false
  }
}

// Push: upload all dirty local rows to Supabase.
// Runs when the browser comes back online, after pull.
export async function pushSync() {
  const shop = shopId()
  if (!shop) return
  if (isSyncing) return
  isSyncing = true

  try {
    // Order matters: items and customers must exist on the server
    // before bills and payments that reference them are uploaded.
    await pushItems(shop)
    await pushCustomers(shop)
    await pushBills(shop)
    await pushPayments(shop)
    await drainStockOutbox()
  } finally {
    isSyncing = false
  }
}

// Full sync: pull first, then push.
export async function fullSync() {
  const shop = shopId()
  if (!shop) return
  if (isSyncing) return

  await pullSync()
  await pushSync()
}

// ── Pull ──────────────────────────────────────────────────────────────────────

async function pullItems(shop: string) {
  const { data, error } = await supabase
    .from('items')
    .select('id, shop_id, name, price_paise, unit, favourite, available_qty, created_at')
    .eq('shop_id', shop)

  if (error) {
    console.error('[sync] pullItems failed:', error.message)
    return
  }

  // Rows from the server are clean — mark not_synced: 0
  // bulkPut overwrites any local row with the same id (last write wins)
  await db.items.bulkPut(
    data.map(row => ({ ...row, not_synced: 0 }))
  )

  console.log(`[sync] pulled ${data.length} items`)
}

async function pullCustomers(shop: string) {
  const { data, error } = await supabase
    .from('customers')
    .select('id, shop_id, name, phone, created_at')
    .eq('shop_id', shop)

  if (error) {
    console.error('[sync] pullCustomers failed:', error.message)
    return
  }

  await db.customers.bulkPut(
    data.map(row => ({ ...row, not_synced: 0 }))
  )

  console.log(`[sync] pulled ${data.length} customers`)
}

async function pullBills(shop: string) {
  const { data, error } = await supabase
    .from('bills')
    .select('id, shop_id, customer_id, lines, discount_paise, total_paise, payment_mode, created_by, created_at')
    .eq('shop_id', shop)

  if (error) {
    console.error('[sync] pullBills failed:', error.message)
    return
  }

  await db.bills.bulkPut(
    data.map(row => ({
      ...row,
      // Supabase returns jsonb as a string when selected via REST —
      // parse it if needed so bill.lines is always a proper array in Dexie
      lines: typeof row.lines === 'string' ? JSON.parse(row.lines) : row.lines,
      not_synced: 0,
    }))
  )

  console.log(`[sync] pulled ${data.length} bills`)
}

async function pullPayments(shop: string) {
  const { data, error } = await supabase
    .from('payments')
    .select('id, shop_id, customer_id, amount_paise, mode, created_by, created_at')
    .eq('shop_id', shop)

  if (error) {
    console.error('[sync] pullPayments failed:', error.message)
    return
  }

  await db.payments.bulkPut(
    data.map(row => ({ ...row, not_synced: 0 }))
  )

  console.log(`[sync] pulled ${data.length} payments`)
}

// ── Push ──────────────────────────────────────────────────────────────────────

async function pushItems(shop: string) {
  const dirty = await db.items
    .where('not_synced').equals(1)
    .filter(i => i.shop_id === shop)
    .toArray()

  if (dirty.length === 0) return

  // Never upload available_qty, not_synced — strip them before sending
  const rows = dirty.map(({ available_qty: _aq, not_synced: _ns, ...rest }) => rest)

  const { error } = await supabase
    .from('items')
    .upsert(rows, { onConflict: 'id', ignoreDuplicates: false })

  if (error) {
    console.error('[sync] pushItems failed:', error.message)
    return
  }

  // Mark as synced in Dexie
  await db.items.bulkPut(dirty.map(i => ({ ...i, not_synced: 0 })))
  console.log(`[sync] pushed ${dirty.length} items`)
}

async function pushCustomers(shop: string) {
  const dirty = await db.customers
    .where('not_synced').equals(1)
    .filter(c => c.shop_id === shop)
    .toArray()

  if (dirty.length === 0) return

  const rows = dirty.map(({ not_synced: _ns, ...rest }) => rest)

  const { error } = await supabase
    .from('customers')
    .upsert(rows, { onConflict: 'id', ignoreDuplicates: false })

  if (error) {
    console.error('[sync] pushCustomers failed:', error.message)
    return
  }

  await db.customers.bulkPut(dirty.map(c => ({ ...c, not_synced: 0 })))
  console.log(`[sync] pushed ${dirty.length} customers`)
}

async function pushBills(shop: string) {
  const dirty = await db.bills
    .where('not_synced').equals(1)
    .filter(b => b.shop_id === shop)
    .toArray()

  if (dirty.length === 0) return

  // Bills are insert-only — use ignoreDuplicates so a retry never errors
  const rows = dirty.map(({ not_synced: _ns, ...rest }) => rest)

  const { error } = await supabase
    .from('bills')
    .upsert(rows, { onConflict: 'id', ignoreDuplicates: true })

  if (error) {
    console.error('[sync] pushBills failed:', error.message)
    return
  }

  await db.bills.bulkPut(dirty.map(b => ({ ...b, not_synced: 0 })))
  console.log(`[sync] pushed ${dirty.length} bills`)
}

async function pushPayments(shop: string) {
  const dirty = await db.payments
    .where('not_synced').equals(1)
    .filter(p => p.shop_id === shop)
    .toArray()

  if (dirty.length === 0) return

  // Payments are also insert-only
  const rows = dirty.map(({ not_synced: _ns, ...rest }) => rest)

  const { error } = await supabase
    .from('payments')
    .upsert(rows, { onConflict: 'id', ignoreDuplicates: true })

  if (error) {
    console.error('[sync] pushPayments failed:', error.message)
    return
  }

  await db.payments.bulkPut(dirty.map(p => ({ ...p, not_synced: 0 })))
  console.log(`[sync] pushed ${dirty.length} payments`)
}

// ── Stock outbox ──────────────────────────────────────────────────────────────

// Calls apply_stock_change RPC for each pending outbox entry.
// The RPC uses the entry's id as an idempotency key — safe to retry.
// On success the row is deleted from the outbox.
async function drainStockOutbox() {
  const entries = await db.stockOutbox.toArray()
  if (entries.length === 0) return

  for (const entry of entries) {
    const { error } = await supabase.rpc('apply_stock_change', {
      p_id: entry.id,
      p_item_id: entry.item_id,
      p_quantity: entry.quantity,
    })

    if (error) {
      console.error(`[sync] apply_stock_change failed for ${entry.item_id}:`, error.message)
      // Don't delete — leave it in outbox to retry next time
      continue
    }

    await db.stockOutbox.delete(entry.id)
    console.log(`[sync] stock change applied for item ${entry.item_id}`)
  }
}

// ── Online listener ───────────────────────────────────────────────────────────

// Register once from main.tsx.
// Fires a full sync (pull then push) whenever connectivity returns.
export function registerOnlineListener() {
  window.addEventListener('online', () => {
    console.log('[sync] back online — starting full sync')
    triggerFull()
  })
}

// ── Auto push ─────────────────────────────────────────────────────────────────

// Call pushSync if network is available. Used to push immediately after
// any local write without waiting for the next online event or page refresh.
export async function triggerPush() {
  if (!navigator.onLine) return   // offline — sync engine will catch it on reconnect

  const before = await countDirty()
  await pushSync()
  const after = await countDirty()

  // Notify only when there was something to sync and it's all clear now
  if (before > 0 && after === 0) {
    notifySyncComplete()
  }
}

// Pull then push, with sync-complete notification.
// Used by the online listener so the notification fires on reconnect too.
async function triggerFull() {
  const before = await countDirty()
  await fullSync()
  const after = await countDirty()

  if (before > 0 && after === 0) {
    notifySyncComplete()
  }
}

async function countDirty(): Promise<number> {
  const [items, customers, bills, payments, outbox] = await Promise.all([
    db.items.where('not_synced').equals(1).count(),
    db.customers.where('not_synced').equals(1).count(),
    db.bills.where('not_synced').equals(1).count(),
    db.payments.where('not_synced').equals(1).count(),
    db.stockOutbox.count(),
  ])
  return items + customers + bills + payments + outbox
}
