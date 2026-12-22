import Dexie, { type Table } from 'dexie'

export type Item = {
  id: string
  shop_id: string
  name: string
  price_paise: number
  unit: string
  favourite: boolean
  created_at: string
  dirty: number // 1 = not synced yet
}

class DB extends Dexie {
  items!: Table<Item, string>
  constructor() {
    super('quickbill-steps')
    this.version(1).stores({ items: 'id, dirty' })
  }
}

export const db = new DB()