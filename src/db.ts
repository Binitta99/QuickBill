import Dexie, { type Table } from 'dexie'

// ── Lookup tables ─────────────────────────────────────────────────────────────

export type Category = {
  id: string
  name: string        // Rice, Chilli Powder, Soap, etc.
}

export type Brand = {
  id: string
  name: string        // Brahmins, India Gate, Loose, etc.
}

export type Variety = {
  id: string
  category_id: string
  name: string        // Ponni, Basmati, White, Brown, etc.
}

// ── Item ──────────────────────────────────────────────────────────────────────

export type Item = {
  id: string
  category_id: string
  brand_id: string
  variety_id: string | null   // null for items without variety (Soap, Oil)
  pack_qty: number | null     // 500, 1, 5 — null for loose
  pack_unit: string | null    // g, kg, ml, litre, sticks — null for loose
  selling_unit: string        // kg, packet, piece, litre
  price: number               // rupees
  favourite: boolean
  available_qty: number
  not_synced: number
}

/** Compute display name from item parts + lookup data */
export function itemDisplayName(
  item: Item,
  categories: Category[],
  brands: Brand[],
  varieties: Variety[]
): string {
  const category = categories.find(c => c.id === item.category_id)?.name ?? ''
  const brand    = brands.find(b => b.id === item.brand_id)?.name ?? ''
  const variety  = item.variety_id ? (varieties.find(v => v.id === item.variety_id)?.name ?? '') : ''
  const pack     = item.pack_qty != null
    ? `${item.pack_qty}${item.pack_unit}`
    : ''

  return [brand, variety, category, pack].filter(Boolean).join(' ')
}

// ── Customer ──────────────────────────────────────────────────────────────────

export type Customer = {
  id: string
  shop_id?: string
  name: string
  phone: string | null
  address?: string
  id_proof_path?: string | null
  total_credit_amount?: number
  sms_reminder_consent?: boolean
  not_synced: number
}

export type CustomerDoc = {
  customer_id: string
  file: Blob
  uploaded?: number
}

// ── Bill ──────────────────────────────────────────────────────────────────────

export type BillLine = {
  item_id: string
  name: string        // snapshot of display name at billing time
  unit: string        // snapshot of selling_unit
  price: number       // rupees — snapshot at billing time
  quantity: number
}

export type Bill = {
  id: string
  shop_id?: string
  customer_id: string | null
  lines: BillLine[]
  discount: number    // rupees
  total: number       // rupees
  payment_mode: 'cash' | 'upi' | 'credit'
  created_by: string
  created_at: string
  is_edited: number   // 0 = never edited, 1 = has been edited
  edited_at?: string  // timestamp of last edit
  edited_by?: string  // user_id of last editor
  not_synced: number
}

export const billTotal = (bill: Bill): number => bill.total

// ── Repayment ─────────────────────────────────────────────────────────────────

export type Repayment = {
  id: string
  customer_id: string
  amount: number      // rupees
  mode: 'cash' | 'upi'
  created_by: string
  created_at: string
  not_synced: number
}

// ── Stock outbox ──────────────────────────────────────────────────────────────

export type StockOutboxEntry = {
  id: string
  item_id: string
  quantity: number
}

// ── Dexie DB ──────────────────────────────────────────────────────────────────

class DB extends Dexie {
  categories!: Table<Category, string>
  brands!: Table<Brand, string>
  varieties!: Table<Variety, string>
  items!: Table<Item, string>
  customers!: Table<Customer, string>
  customerDocs!: Table<CustomerDoc, string>
  bills!: Table<Bill, string>
  repayments!: Table<Repayment, string>
  stockOutbox!: Table<StockOutboxEntry, string>

  constructor() {
    super('quickbill-steps')

    this.version(1).stores({ items: 'id, dirty' })

    this.version(2).stores({
      items:       'id, not_synced',
      customers:   'id, shop_id, not_synced',
      bills:       'id, shop_id, customer_id, payment_mode, created_at, not_synced',
      payments:    'id, shop_id, customer_id, created_at, not_synced',
      stockOutbox: 'id, item_id',
    })

    this.version(3).stores({ items: 'id, shop_id, not_synced' })

    this.version(4).stores({
      items:     'id, not_synced',
      customers: 'id, not_synced',
      bills:     'id, customer_id, payment_mode, created_at, not_synced',
      payments:  'id, customer_id, created_at, not_synced',
    })

    this.version(5).stores({
      items:        'id, not_synced',
      customers:    'id, not_synced',
      bills:        'id, customer_id, payment_mode, created_at, not_synced',
      payments:     'id, customer_id, created_at, not_synced',
      stockOutbox:  'id, item_id',
      customerDocs: 'customer_id',
    })

    this.version(6).stores({ customers: 'id, not_synced' })

    this.version(7).stores({
      items:        'id, not_synced',
      customers:    'id, not_synced',
      bills:        'id, customer_id, payment_mode, created_at, not_synced',
      repayments:   'id, customer_id, created_at, not_synced',
      stockOutbox:  'id, item_id',
      customerDocs: 'customer_id',
    })

    // Version 8: add categories, brands, varieties tables
    // items gains category_id, brand_id, variety_id, pack_qty, pack_unit, selling_unit
    // name column removed from items (now computed from lookup tables)
    this.version(8).stores({
      categories: 'id',
      brands:     'id',
      varieties:  'id, category_id',
      items:      'id, category_id, brand_id, not_synced',
      customers:  'id, not_synced',
      bills:      'id, customer_id, payment_mode, created_at, not_synced',
      repayments: 'id, customer_id, created_at, not_synced',
      stockOutbox:'id, item_id',
      customerDocs:'customer_id',
    })

    // Version 9: add bill edit tracking
    // bills gains is_edited, edited_at, edited_by for audit trail
    this.version(9).stores({
      categories:  'id',
      brands:      'id',
      varieties:   'id, category_id',
      items:       'id, category_id, brand_id, not_synced',
      customers:   'id, not_synced',
      bills:       'id, customer_id, payment_mode, created_at, not_synced',
      repayments:  'id, customer_id, created_at, not_synced',
      stockOutbox: 'id, item_id',
      customerDocs:'customer_id',
    })
  }
}

export const db = new DB()
