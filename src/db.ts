import Dexie, { type Table } from 'dexie'

export type Item = {
  id: string
  name: string
  price: number          // rupees (e.g. 32.50)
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
  address?: string
  id_proof_path?: string | null
  total_credit_amount?: number  // cached running balance
  not_synced: number
}

export type CustomerDoc = {
  customer_id: string
  file: Blob
  uploaded?: number
}

// One item inside a bill (stored locally, synced to bill_items table)
export type BillLine = {
  item_id: string
  name: string
  unit: string
  price: number          // rupees
  quantity: number
}

export type Bill = {
  id: string
  shop_id?: string
  customer_id: string | null
  lines: BillLine[]
  discount: number       // rupees
  total: number          // rupees — stored and synced
  payment_mode: 'cash' | 'upi' | 'credit'
  created_by: string
  created_at: string
  not_synced: number
}

/** Calculate bill total from lines (for local use / verification) */
export const billTotal = (bill: Bill): number => bill.total

export type Repayment = {
  id: string
  customer_id: string
  amount: number         // rupees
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

    this.version(3).stores({
      items: 'id, shop_id, not_synced',
    })

    this.version(4).stores({
      items:       'id, not_synced',
      customers:   'id, not_synced',
      bills:       'id, customer_id, payment_mode, created_at, not_synced',
      payments:    'id, customer_id, created_at, not_synced',
    })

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
    })

    // Version 7: rename payments → repayments, change paise to rupees
    this.version(7).stores({
      items:       'id, not_synced',
      customers:   'id, not_synced',
      bills:       'id, customer_id, payment_mode, created_at, not_synced',
      repayments:  'id, customer_id, created_at, not_synced',
      stockOutbox: 'id, item_id',
      customerDocs:'customer_id',
    })
  }
}

export const db = new DB()
