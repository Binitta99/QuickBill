import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Item } from '../db'
import { shopId } from '../data'

const blank = { name: '', price: '', unit: 'kg', favourite: false }
const units = ['kg', 'litre', 'piece', 'packet']

export default function Items() {
  const items = useLiveQuery(() => db.items.filter(i => i.shop_id === shopId()).toArray(), []) ?? []
  const [form, setForm] = useState(blank)
  const [editing, setEditing] = useState<Item | null>(null)

  async function saveItem(e: { preventDefault(): void }) {
    e.preventDefault()
    const price_paise = Math.round(Number(form.price) * 100)
    if (!form.name.trim() || price_paise <= 0) return alert('Enter a name and price.')

    try {
      const current = editing ? await db.items.get(editing.id) : undefined
      await db.items.put({
        id: editing?.id ?? crypto.randomUUID(),
        shop_id: shopId(),
        created_at: editing?.created_at ?? new Date().toISOString(),
        name: form.name.trim(),
        price_paise,
        unit: form.unit,
        favourite: form.favourite,
        available_qty: current?.available_qty ?? 0,
        not_synced: 1,
      })
      setForm(blank)
      setEditing(null)
    } catch (err) {
      alert((err as Error).message)
    }
  }

  function edit(i: Item) {
    setEditing(i)
    setForm({ name: i.name, price: String(i.price_paise / 100), unit: i.unit, favourite: i.favourite })
  }

  return (
    <>
      <form className="card" onSubmit={saveItem}>
        <h2>{editing ? 'Edit item' : 'Add item'}</h2>
        <input placeholder="Item name" aria-label="Item name" value={form.name}
          onChange={e => setForm({ ...form, name: e.target.value })} />
        <input type="number" step="0.01" min="0" placeholder="Price ₹" aria-label="Price in rupees"
          value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} />
        <select aria-label="Unit" value={form.unit}
          onChange={e => setForm({ ...form, unit: e.target.value })}>
          {units.map(u => <option key={u} value={u}>{u}</option>)}
        </select>
        <p>
          <label>
            <input type="checkbox" checked={form.favourite}
              onChange={e => setForm({ ...form, favourite: e.target.checked })} /> Favourite
          </label>
        </p>
        <button className="primary">Save item</button>
        {editing && (
          <button type="button" onClick={() => { setEditing(null); setForm(blank) }}>Cancel</button>
        )}
      </form>

      {items.map(i => (
        <div className="row" key={i.id}>
          <span>{i.favourite ? '★ ' : ''}{i.name}, ₹{(i.price_paise / 100).toFixed(2)}/{i.unit}</span>
          <button type="button" aria-label={`Edit ${i.name}`} onClick={() => edit(i)}>Edit</button>
        </div>
      ))}
    </>
  )
}