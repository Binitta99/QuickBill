import { supabase, shopId } from './data'
import { db } from './db'
import { uploadDocs } from './docsync'
import { notifySyncComplete } from './notify'

let isSyncing = false

// ── Main entry points ─────────────────────────────────────────────────────────

export async function pullSync() {
  if (!shopId()) return
  if (isSyncing) return
  isSyncing = true
  try {
    await pullCategories()
    await pullBrands()
    await pullVarieties()
    await pullItems()
    await pullCustomers()
    await pullBills()
    await pullRepayments()
  } finally {
    isSyncing = false
  }
}

export async function pushSync() {
  if (!shopId()) return
  if (isSyncing) return
  isSyncing = true
  try {
    await pushItems()
    await pushCustomers()
    await uploadDocs()
    await pushBills()
    await pushRepayments()
    await drainStockOutbox()
  } finally {
    isSyncing = false
  }
}

export async function fullSync() {
  if (!shopId()) return
  if (isSyncing) return
  await pullSync()
  await pushSync()
}

// ── Pull ──────────────────────────────────────────────────────────────────────

async function pullCategories() {
  const { data, error } = await supabase.from('categories').select('id, name')
  if (error) { console.error('[sync] pullCategories failed:', error.message); return }
  await db.categories.bulkPut(data)
  console.log(`[sync] pulled ${data.length} categories`)
}

async function pullBrands() {
  const { data, error } = await supabase.from('brands').select('id, name')
  if (error) { console.error('[sync] pullBrands failed:', error.message); return }
  await db.brands.bulkPut(data)
  console.log(`[sync] pulled ${data.length} brands`)
}

async function pullVarieties() {
  const { data, error } = await supabase.from('varieties').select('id, category_id, name')
  if (error) { console.error('[sync] pullVarieties failed:', error.message); return }
  await db.varieties.bulkPut(data)
  console.log(`[sync] pulled ${data.length} varieties`)
}

async function pullItems() {
  const { data, error } = await supabase
    .from('items')
    .select('id, category_id, brand_id, variety_id, pack_qty, pack_unit, selling_unit, price, favourite, available_qty')

  if (error) { console.error('[sync] pullItems failed:', error.message); return }

  await db.items.bulkPut(data.map(row => ({
    ...row,
    price: Number(row.price),
    pack_qty: row.pack_qty != null ? Number(row.pack_qty) : null,
    not_synced: 0,
  })))
  console.log(`[sync] pulled ${data.length} items`)
}

async function pullCustomers() {
  const { data, error } = await supabase
    .from('customers')
    .select('id, name, phone, address, id_proof_path, total_credit_amount, sms_reminder_consent')

  if (error) { console.error('[sync] pullCustomers failed:', error.message); return }

  const localDirty = await db.customers.where('not_synced').equals(1).toArray()
  const dirtyIds = new Set(localDirty.map(c => c.id))
  const synced = data
    .filter(row => !dirtyIds.has(row.id))
    .map(row => ({ ...row, sms_reminder_consent: row.sms_reminder_consent ?? false, not_synced: 0 }))

  await db.customers.bulkPut([...synced, ...localDirty])
  console.log(`[sync] pulled ${data.length} customers`)
}

async function pullBills() {
  const { data, error } = await supabase
    .from('bills')
    .select(`
      id, customer_id, discount, total,
      payment_mode, created_by, created_at,
      is_edited, edited_at, edited_by,
      bill_items ( item_id, name, unit, price, quantity )
    `)

  if (error) { console.error('[sync] pullBills failed:', error.message); return }

  await db.bills.bulkPut(
    data.map(row => ({
      id: row.id,
      customer_id: row.customer_id,
      discount: Number(row.discount),
      total: Number(row.total),
      payment_mode: row.payment_mode,
      created_by: row.created_by,
      created_at: row.created_at,
      is_edited: row.is_edited ?? 0,
      edited_at: row.edited_at,
      edited_by: row.edited_by,
      lines: (row.bill_items as { item_id: string; name: string; unit: string; price: number; quantity: number }[])
        .map(l => ({ ...l, price: Number(l.price) })) ?? [],
      not_synced: 0,
    }))
  )

  console.log(`[sync] pulled ${data.length} bills`)
}

async function pullRepayments() {
  const { data, error } = await supabase
    .from('repayments')
    .select('id, customer_id, amount, mode, created_by, created_at')

  if (error) { console.error('[sync] pullRepayments failed:', error.message); return }

  await db.repayments.bulkPut(data.map(row => ({ ...row, amount: Number(row.amount), not_synced: 0 })))
  console.log(`[sync] pulled ${data.length} repayments`)
}

// ── Push ──────────────────────────────────────────────────────────────────────

async function pushItems() {
  const dirty = await db.items.where('not_synced').equals(1).toArray()
  if (dirty.length === 0) return

  const rows = dirty.map(({ available_qty: _aq, not_synced: _ns, ...rest }) => rest)

  const { error } = await supabase
    .from('items')
    .upsert(rows, { onConflict: 'id', ignoreDuplicates: false })

  if (error) { console.error('[sync] pushItems failed:', error.message); return }

  await db.items.bulkPut(dirty.map(i => ({ ...i, not_synced: 0 })))
  console.log(`[sync] pushed ${dirty.length} items`)
}
async function pushCustomers() {
  const dirty = await db.customers.where('not_synced').equals(1).toArray()
  if (dirty.length === 0) return

  const rows = dirty.map(({ id, name, phone, address, id_proof_path, sms_reminder_consent }) => ({
    id, name, phone, address, id_proof_path, sms_reminder_consent: sms_reminder_consent ?? false,
  }))

  const { error } = await supabase
    .from('customers')
    .upsert(rows, { onConflict: 'id', ignoreDuplicates: false })

  if (error) { console.error('[sync] pushCustomers failed:', error.message); return }

  await db.customers.bulkPut(dirty.map(c => ({ ...c, not_synced: 0 })))
  console.log(`[sync] pushed ${dirty.length} customers`)
}

async function pushBills() {
  const dirty = await db.bills.where('not_synced').equals(1).toArray()
  if (dirty.length === 0) return

  // Push bills without lines
  const billRows = dirty.map(({ not_synced: _ns, lines: _l, shop_id: _sid, ...rest }) => ({
    ...rest,
    is_edited: rest.is_edited ?? 0,
  }))

  const { error: billError } = await supabase
    .from('bills')
    .upsert(billRows, { onConflict: 'id', ignoreDuplicates: true })

  if (billError) { console.error('[sync] pushBills failed:', billError.message); return }

  // Push bill_items
  const itemRows = dirty.flatMap(b =>
    b.lines.map(line => ({
      bill_id: b.id,
      item_id: line.item_id,
      name: line.name,
      unit: line.unit,
      price: line.price,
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

async function pushRepayments() {
  const dirty = await db.repayments.where('not_synced').equals(1).toArray()
  if (dirty.length === 0) return

  const rows = dirty.map(({ not_synced: _ns, ...rest }) => rest)

  const { error } = await supabase
    .from('repayments')
    .upsert(rows, { onConflict: 'id', ignoreDuplicates: true })

  if (error) { console.error('[sync] pushRepayments failed:', error.message); return }

  await db.repayments.bulkPut(dirty.map(p => ({ ...p, not_synced: 0 })))
  console.log(`[sync] pushed ${dirty.length} repayments`)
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

  if (before > 0 && after === 0) notifySyncComplete()
}

async function triggerFull() {
  const before = await countDirty()
  await fullSync()
  const after = await countDirty()

  if (before > 0 && after === 0) notifySyncComplete()
}

async function countDirty(): Promise<number> {
  const [items, customers, bills, repayments, outbox] = await Promise.all([
    db.items.where('not_synced').equals(1).count(),
    db.customers.where('not_synced').equals(1).count(),
    db.bills.where('not_synced').equals(1).count(),
    db.repayments.where('not_synced').equals(1).count(),
    db.stockOutbox.count(),
  ])
  return items + customers + bills + repayments + outbox
}
