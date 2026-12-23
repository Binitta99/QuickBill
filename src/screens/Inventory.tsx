import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Item } from '../db'
import { shopId } from '../data'

const rupees = (p: number) => `₹${(p / 100).toFixed(2)}`

export default function Inventory() {
  const items = useLiveQuery(
    () => db.items.filter(i => i.shop_id === shopId()).toArray(),
    []
  ) ?? []

  const outbox = useLiveQuery(() => db.stockOutbox.toArray(), []) ?? []

  const [selected, setSelected] = useState<Item | null>(null)
  const [qty, setQty] = useState('')
  const [type, setType] = useState<'restock' | 'correction'>('restock')
  const [saving, setSaving] = useState(false)

  // Map item_id → pending quantity change from outbox (not yet synced to server)
  const pendingMap = new Map<string, number>()
  for (const entry of outbox) {
    pendingMap.set(entry.item_id, (pendingMap.get(entry.item_id) ?? 0) + entry.quantity)
  }

  async function submitChange(e: { preventDefault(): void }) {
    e.preventDefault()
    if (!selected) return
    const quantity = Number(qty)
    if (!qty || quantity <= 0) return alert('Enter a quantity greater than 0.')

    setSaving(true)
    try {
      await db.stockOutbox.add({
        id: crypto.randomUUID(),       // idempotency key for the RPC
        item_id: selected.id,
        quantity: type === 'restock' ? quantity : -quantity,
      })
      setQty('')
      setSelected(null)
    } catch (err) {
      alert((err as Error).message)
    }
    setSaving(false)
  }

  const lowStock = items.filter(i => i.available_qty <= 5)

  return (
    <section>
      <h2>Inventory</h2>

      {/* Low stock warning */}
      {lowStock.length > 0 && (
        <div className="card" role="alert">
          <strong>⚠️ Low stock</strong>
          <ul style={{ margin: '8px 0 0', paddingLeft: '20px' }}>
            {lowStock.map(i => (
              <li key={i.id}>
                {i.name} — {i.available_qty} {i.unit} remaining
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Stock list */}
      <div className="card">
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--line)' }}>
              <th style={{ textAlign: 'left', padding: '6px 0' }}>Item</th>
              <th style={{ textAlign: 'right', padding: '6px 0' }}>Price</th>
              <th style={{ textAlign: 'right', padding: '6px 0' }}>In stock</th>
              <th style={{ textAlign: 'right', padding: '6px 0' }}>Pending</th>
              <th aria-label="Action" />
            </tr>
          </thead>
          <tbody>
            {items.map(i => {
              const pending = pendingMap.get(i.id) ?? 0
              return (
                <tr key={i.id} style={{ borderBottom: '1px solid var(--line)' }}>
                  <td style={{ padding: '8px 0' }}>
                    {i.favourite ? '★ ' : ''}{i.name}
                  </td>
                  <td style={{ textAlign: 'right', padding: '8px 0' }}>
                    {rupees(i.price_paise)}/{i.unit}
                  </td>
                  <td style={{ textAlign: 'right', padding: '8px 0',
                    color: i.available_qty <= 5 ? '#c0392b' : 'inherit',
                    fontWeight: i.available_qty <= 5 ? 700 : 400 }}>
                    {i.available_qty} {i.unit}
                  </td>
                  <td style={{ textAlign: 'right', padding: '8px 0',
                    color: pending !== 0 ? '#7a5c00' : 'var(--muted)' }}>
                    {pending !== 0 ? `${pending > 0 ? '+' : ''}${pending}` : '—'}
                  </td>
                  <td style={{ textAlign: 'right', padding: '8px 4px' }}>
                    <button
                      type="button"
                      aria-label={`Update stock for ${i.name}`}
                      onClick={() => { setSelected(i); setQty(''); setType('restock') }}
                    >
                      Update
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {items.length === 0 && <p className="muted">No items yet. Add them on the Items screen.</p>}
      </div>

      {/* Restock / correction form */}
      {selected && (
        <div className="card">
          <h3>Update stock — {selected.name}</h3>
          <p className="muted">
            Current: {selected.available_qty} {selected.unit}
            {(pendingMap.get(selected.id) ?? 0) !== 0 &&
              ` · Pending: ${pendingMap.get(selected.id)! > 0 ? '+' : ''}${pendingMap.get(selected.id)}`}
          </p>

          <form onSubmit={submitChange}>
            <fieldset style={{ border: 'none', padding: 0, margin: '0 0 12px' }}>
              <legend style={{ fontWeight: 600, marginBottom: 8 }}>Type</legend>
              <label style={{ marginRight: 16 }}>
                <input
                  type="radio" name="type" value="restock"
                  checked={type === 'restock'}
                  onChange={() => setType('restock')}
                />{' '}
                Restock (add stock)
              </label>
              <label>
                <input
                  type="radio" name="type" value="correction"
                  checked={type === 'correction'}
                  onChange={() => setType('correction')}
                />{' '}
                Correction (remove stock)
              </label>
            </fieldset>

            <input
              type="number"
              min="0.01"
              step={selected.unit === 'kg' || selected.unit === 'litre' ? '0.1' : '1'}
              inputMode="decimal"
              placeholder={`Quantity in ${selected.unit}`}
              aria-label={`Quantity in ${selected.unit}`}
              value={qty}
              onChange={e => setQty(e.target.value)}
              required
            />

            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => setSelected(null)}>Cancel</button>
              <button type="submit" className="primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {outbox.length > 0 && (
        <p className="muted" style={{ textAlign: 'center' }}>
          ⏳ {outbox.length} stock change{outbox.length > 1 ? 's' : ''} pending sync
        </p>
      )}
    </section>
  )
}
