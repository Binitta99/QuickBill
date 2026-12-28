import { supabase, shopId } from './data'
import { db } from './db'
import { notifySyncComplete } from './notify'

let isSyncing = false

// ── Main entry points ─────────────────────────────────────────────────────────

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

export async function pushSync() {
  const shop = shopId()
  if (!shop) return
  if (isSyncing) return
  isSyncing = true
  try {
    await pushItems(shop)
    await pushCustomers(shop)
    await pushBills(shop)
    await pushPayments(shop)
    await drainStockOutbox()
  } finally {
    isSyncing = false
  }
}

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
    .select('id, shop_id, name, price_paise, unit, favourite, available_qty')
    .eq('shop_id', shop)

  if (error) { console.error('[sync] pullItems failed:', error.message); return }

  await db.items.bulkPut(data.map(row => ({ ...row, not_synced: 0 })))
  console.log(`[sync] pulled ${data.length} items`)
}

async function pullCustomers(shop: string) {
  const { data, error } = await supabase
    .from('customers')
    .select('id, shop_id, name, phone')
    .eq('shop_id', shop)

  if (error) { console.error('[sync] pullCustomers failed:', error.message); return }

  await db.customers.bulkPut(data.map(row => ({ ...row, not_synced: 0 })))
  console.log(`[sync] pulled ${data.length} customers`)
}

async function pullBills(shop: string) {
  // Fetch bills with their items joined from bill_items table
  const { data, error } = await supabase
    .from('bills')
    .select(`
      id, shop_id, customer_id, discount_paise, total_paise,
      payment_mode, created_by, created_at,
      bill_items ( item_id, name, unit, price_paise, quantity )
    `)
    .eq('shop_id', shop)

  if (error) { console.error('[sync] pullBills failed:', error.message); return }

  await db.bills.bulkPut(
    data.map(row => ({
      id: row.id,
      shop_id: row.shop_id,
      customer_id: row.customer_id,
      discount_paise: row.discount_paise,
      total_paise: row.total_paise,
      payment_mode: row.payment_mode,
      created_by: row.created_by,
      created_at: row.created_at,
      // bill_items comes back as an array from the join
      lines: (row.bill_items as { item_id: string; name: string; unit: string; price_paise: number; quantity: number }[]) ?? [],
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

  if (error) { console.error('[sync] pullPayments failed:', error.message); return }

  await db.payments.bulkPut(data.map(row => ({ ...row, not_synced: 0 })))
  console.log(`[sync] pulled ${data.length} payments`)
}

// ── Push ──────────────────────────────────────────────────────────────────────

async function pushItems(shop: string) {
  const dirty = await db.items
    .where('not_synced').equals(1)
    .filter(i => i.shop_id === shop)
    .toArray()

  if (dirty.length === 0) return

  // Strip local-only fields before uploading
  const rows = dirty.map(({ available_qty: _aq, not_synced: _ns, ...rest }) => rest)

  const { error } = await supabase
    .from('items')
    .upsert(rows, { onConflict: 'id', ignoreDuplicates: false })

  if (error) { console.error('[sync] pushItems failed:', error.message); return }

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

  if (error) { console.error('[sync] pushCustomers failed:', error.message); return }

  await db.customers.bulkPut(dirty.map(c => ({ ...c, not_synced: 0 })))
  console.log(`[sync] pushed ${dirty.length} customers`)
}

async function pushBills(shop: string) {
  const dirty = await db.bills
    .where('not_synced').equals(1)
    .filter(b => b.shop_id === shop)
    .toArray()

  if (dirty.length === 0) return

  // Push bills first (without lines — lines go to bill_items)
  const billRows = dirty.map(({ not_synced: _ns, lines: _l, ...rest }) => rest)

  const { error: billError } = await supabase
    .from('bills')
    .upsert(billRows, { onConflict: 'id', ignoreDuplicates: true })

  if (billError) { console.error('[sync] pushBills failed:', billError.message); return }

  // Push bill_items for each bill
  const itemRows = dirty.flatMap(b =>
    b.lines.map(line => ({
      bill_id: b.id,
      item_id: line.item_id,
      name: line.name,
      unit: line.unit,
      price_paise: line.price_paise,
      quantity: line.quantity,
    }))
  )

  if (itemRows.length > 0) {
    const { error: itemError } = await supabase
      .from('bill_items')
      .upsert(itemRows, { onConflict: 'bill_id,item_id', ignoreDuplicates: true })

    if (itemError) { console.error('[sync] pushBillItems failed:', itemError.message); return }
  }

  await db.bills.bulkPut(dirty.map(b => ({ ...b, not_synced: 0 })))
  console.log(`[sync] pushed ${dirty.length} bills with ${itemRows.length} items`)
}

async function pushPayments(shop: string) {
  const dirty = await db.payments
    .where('not_synced').equals(1)
    .filter(p => p.shop_id === shop)
    .toArray()

  if (dirty.length === 0) return

  const rows = dirty.map(({ not_synced: _ns, ...rest }) => rest)

  const { error } = await supabase
    .from('payments')
    .upsert(rows, { onConflict: 'id', ignoreDuplicates: true })

  if (error) { console.error('[sync] pushPayments failed:', error.message); return }

  await db.payments.bulkPut(dirty.map(p => ({ ...p, not_synced: 0 })))
  console.log(`[sync] pushed ${dirty.length} payments`)
}

// ── Stock outbox ──────────────────────────────────────────────────────────────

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
      continue
    }

    await db.stockOutbox.delete(entry.id)
    console.log(`[sync] stock change applied for item ${entry.item_id}`)
  }
}

// ── Online listener ───────────────────────────────────────────────────────────

export function registerOnlineListener() {
  window.addEventListener('online', () => {
    console.log('[sync] back online — starting full sync')
    triggerFull()
  })
}

// ── Auto push ─────────────────────────────────────────────────────────────────

export async function triggerPush() {
  if (!navigator.onLine) return

  const before = await countDirty()
  await pushSync()
  const after = await countDirty()

  if (before > 0 && after === 0) {
    notifySyncComplete()
  }
}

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
