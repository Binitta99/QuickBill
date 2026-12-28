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
  name: string
  phone: string | null
  not_synced: number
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
  bills!: Table<Bill, string>
  payments!: Table<Payment, string>
  stockOutbox!: Table<StockOutboxEntry, string>

  constructor() {
    super('quickbill-steps')

    this.version(1).stores({
      items: 'id, dirty',
    })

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
      // Remove shop_id index from items, customers, bills, payments
      items:     'id, not_synced',
      customers: 'id, not_synced',
      bills:     'id, customer_id, payment_mode, created_at, not_synced',
      payments:  'id, customer_id, created_at, not_synced',
    })
  }
}

export const db = new DB()
