import Dexie, { type Table } from 'dexie'

export type Item = {
  id: string
  shop_id: string
  name: string
  price_paise: number
  unit: string
  favourite: boolean
  available_qty: number
  created_at: string
  not_synced: number // 1 = not synced yet
}

export type Customer = {
  id: string
  shop_id: string
  name: string
  phone: string | null
  created_at: string
  not_synced: number // 1 = not synced yet
}

// One line inside a bill
export type BillLine = {
  item_id: string
  name: string
  unit: string
  price_paise: number
  quantity: number
}

export type Bill = {
  id: string
  shop_id: string
  customer_id: string | null  // required only when payment_mode = 'credit'
  lines: BillLine[]
  discount_paise: number
  total_paise: number
  payment_mode: 'cash' | 'upi' | 'credit'
  created_by: string          // auth user id
  created_at: string
  not_synced: number          // 1 = not synced yet
}

export type Payment = {
  id: string
  shop_id: string
  customer_id: string
  amount_paise: number
  mode: 'cash' | 'upi'
  created_by: string
  created_at: string
  not_synced: number          // 1 = not synced yet
}

// Each row is one pending apply_stock_change RPC call
export type StockOutboxEntry = {
  id: string          // UUID sent as p_id to the RPC (idempotency key)
  item_id: string
  quantity: number    // positive = restock, negative = correction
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
      // Add shop_id index to items (was missing in v2)
      items: 'id, shop_id, not_synced',
    })
  }
}

export const db = new DB()