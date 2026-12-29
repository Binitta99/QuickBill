import Dexie, { type Table } from 'dexie'

export type Item = {
  id: string
  name: string
  price_paise: number
  unit: string
  favourite: boolean
  available_qty: number
  not_synced: number
}

export type Customer = {
  id: string
  shop_id?: string
  name: string
  phone: string | null
  address?: string          // optional — added by teammate
  id_proof_path?: string | null
  not_synced: number
}

// ID proof file saved locally, then uploaded to Supabase Storage
export type CustomerDoc = {
  customer_id: string
  file: Blob
  uploaded?: number         // 1 = uploaded to cloud
}

// One item inside a bill (stored locally, synced to bill_items table)
export type BillLine = {
  item_id: string
  name: string
  unit: string
  price_paise: number
  quantity: number
}

export type Bill = {
  id: string
  shop_id?: string
  customer_id: string | null
  lines: BillLine[]
  discount_paise: number
  payment_mode: 'cash' | 'upi' | 'credit'
  created_by: string
  created_at: string
  not_synced: number
}

/** Calculate bill total from lines — total_paise is not stored */
export const billTotal = (bill: Bill): number =>
  bill.lines.reduce((s, l) => s + Math.round(l.price_paise * l.quantity), 0) - bill.discount_paise

export type Payment = {
  id: string
  customer_id: string
  amount_paise: number
  mode: 'cash' | 'upi'
  created_by: string
  created_at: string
  not_synced: number
}

export type StockOutboxEntry = {
  id: string
  item_id: string
  quantity: number
}

class DB extends Dexie {
  items!: Table<Item, string>
  customers!: Table<Customer, string>
  customerDocs!: Table<CustomerDoc, string>
  bills!: Table<Bill, string>
  payments!: Table<Payment, string>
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

    this.version(3).stores({
      items: 'id, shop_id, not_synced',
    })

    this.version(4).stores({
      items:       'id, not_synced',
      customers:   'id, not_synced',
      bills:       'id, customer_id, payment_mode, created_at, not_synced',
      payments:    'id, customer_id, created_at, not_synced',
    })

    // Version 5: add customerDocs table (teammate's document upload feature)
    this.version(5).stores({
      items:        'id, not_synced',
      customers:    'id, not_synced',
      bills:        'id, customer_id, payment_mode, created_at, not_synced',
      payments:     'id, customer_id, created_at, not_synced',
      stockOutbox:  'id, item_id',
      customerDocs: 'customer_id',
    })

    this.version(6).stores({
      customers: 'id, not_synced',
    }).upgrade(async tx => {
      await tx.table('customers').toCollection().modify((customer: Customer) => {
        if (customer.address?.trim()) customer.not_synced = 1
      })
    })
  }
}

export const db = new DB()
