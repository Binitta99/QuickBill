import Dexie, { type Table } from 'dexie'

export type Item = {
  id: string
  name: string
  price_paise: number
  unit: string
  favourite: boolean
  available_qty: number
  not_synced: number // 1 = not synced yet
}

export type Customer = {
  id: string
  shop_id?: string
  name: string
  phone: string | null
  address?: string
  created_at?: string
  not_synced: number // 1 = not synced yet
}

// ID proof file: saved here first, then uploaded to the customer-ids bucket
export type CustomerDoc = {
  customer_id: string
  file: Blob
  uploaded?: number // 1 = uploaded
}

// One item inside a bill (stored locally as array, synced to bill_items table)
export type BillLine = {
  item_id: string
  name: string
  unit: string
  price_paise: number
  quantity: number
}

export type Bill = {
  id: string
  customer_id: string | null
  lines: BillLine[]
  discount_paise: number
  total_paise: number
  payment_mode: 'cash' | 'upi' | 'credit'
  created_by: string
  created_at: string
  not_synced: number
}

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
      items:        'id, not_synced',
      customers:    'id, not_synced',
      bills:        'id, customer_id, payment_mode, created_at, not_synced',
      payments:     'id, customer_id, created_at, not_synced',
      stockOutbox:  'id, item_id',
    })

    // Add customerDocs after version 4 so existing version-4 databases receive the store.
    this.version(5).stores({
      items:        'id, not_synced',
      customers:    'id, not_synced',
      bills:        'id, customer_id, payment_mode, created_at, not_synced',
      payments:     'id, customer_id, created_at, not_synced',
      stockOutbox:  'id, item_id',
      customerDocs: 'customer_id',
    })
  }
}

export const db = new DB()
