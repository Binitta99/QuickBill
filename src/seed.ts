import { db } from './db'
import { shopId } from './data'

const dummy: [string, string, number, string, boolean][] = [
  ['11111111-1111-4111-8111-111111111111', 'Rice', 5500, 'kg', true],
  ['22222222-2222-4222-8222-222222222222', 'Sugar', 4500, 'kg', true],
  ['33333333-3333-4333-8333-333333333333', 'Milk', 3000, 'packet', true],
  ['44444444-4444-4444-8444-444444444444', 'Sunflower oil', 16000, 'litre', false],
  ['55555555-5555-4555-8555-555555555555', 'Soap', 4000, 'piece', false],
]

export async function seedItems() {
  if (!shopId()) return
  for (const [id, name, price_paise, unit, favourite] of dummy) {
    if (await db.items.get(id)) continue
    await db.items.put({
      id, shop_id: shopId(), name, price_paise, unit, favourite,
      available_qty: 100, created_at: new Date().toISOString(),
      not_synced: 0, // local test data, not uploaded
    })
  }
}