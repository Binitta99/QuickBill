import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Item } from '../db'
import { notifyStockUpdated } from '../notify'

const rupees = (p: number) => `₹${(p / 100).toFixed(2)}`
const units = ['kg', 'litre', 'piece', 'packet']
const isOwner = () => localStorage.getItem('role') === 'owner'

type NewRow = {
  key: string
  name: string
  price: string
  unit: string
  favourite: boolean
}

const blankRow = (): NewRow => ({
  key: crypto.randomUUID(),
  name: '',
  price: '',
  unit: 'kg',
  favourite: false,
})

type EditState = {
  item: Item
  name: string
  price: string
  unit: string
  favourite: boolean
  stockQty: string
  stockType: 'restock' | 'correction'
}

// ── Main component ────────────────────────────────────────────────────────────

export default function Items() {
  const items = useLiveQuery(() => db.items.toArray(), []) ?? []

  const outbox = useLiveQuery(() => db.stockOutbox.toArray(), []) ?? []

  // Add items panel
  const [showAdd, setShowAdd] = useState(false)
  const [newRows, setNewRows] = useState<NewRow[]>([blankRow()])
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 10

  // Edit modal
  const [editState, setEditState] = useState<EditState | null>(null)

  // Pending stock changes map
  const pendingMap = new Map<string, number>()
  for (const entry of outbox) {
    pendingMap.set(entry.item_id, (pendingMap.get(entry.item_id) ?? 0) + entry.quantity)
  }

  // ── Add items ──────────────────────────────────────────────────────────────

  function updateRow(key: string, change: Partial<NewRow>) {
    setNewRows(rows => rows.map(r => r.key === key ? { ...r, ...change } : r))
  }

  async function saveAllItems(e: { preventDefault(): void }) {
    e.preventDefault()
    const filled = newRows.filter(r => r.name.trim() && Number(r.price) > 0)
    if (filled.length === 0) return alert('Enter at least one item with a name and price.')

    setSaving(true)
    try {
      await db.items.bulkPut(
        filled.map(r => ({
          id: crypto.randomUUID(),
          name: r.name.trim(),
          price_paise: Math.round(Number(r.price) * 100),
          unit: r.unit,
          favourite: r.favourite,
          available_qty: 0,
          not_synced: 1,
        }))
      )
      setNewRows([blankRow()])
      setShowAdd(false)
    } catch (err) {
      alert((err as Error).message)
    }
    setSaving(false)
  }

  // ── Edit item ──────────────────────────────────────────────────────────────

  function openEdit(item: Item) {
    setEditState({
      item,
      name: item.name,
      price: String(item.price_paise / 100),
      unit: item.unit,
      favourite: item.favourite,
      stockQty: '',
      stockType: 'restock',
    })
  }

  async function saveEdit(e: { preventDefault(): void }) {
    e.preventDefault()
    if (!editState) return
    const price_paise = Math.round(Number(editState.price) * 100)
    if (!editState.name.trim() || price_paise <= 0)
      return alert('Enter a name and price.')

    setSaving(true)
    try {
      // Save item details
      await db.items.put({
        ...editState.item,
        name: editState.name.trim(),
        price_paise,
        unit: editState.unit,
        favourite: editState.favourite,
        not_synced: 1,
      })

      // If a stock change was entered, add to outbox
      const qty = Number(editState.stockQty)
      if (editState.stockQty && qty > 0) {
        const finalQty = editState.stockType === 'restock' ? qty : -qty
        await db.stockOutbox.add({
          id: crypto.randomUUID(),
          item_id: editState.item.id,
          quantity: finalQty,
        })
        notifyStockUpdated(editState.name.trim(), finalQty, editState.unit)
      }

      setEditState(null)
    } catch (err) {
      alert((err as Error).message)
    }
    setSaving(false)
  }

  // ── Low stock warnings ─────────────────────────────────────────────────────
  const lowStock = items.filter(i => i.available_qty <= 5)

  // ── Search + pagination ────────────────────────────────────────────────────
  const query = search.trim().toLowerCase()
  const filtered = query
    ? items.filter(i => i.name.toLowerCase().includes(query))
    : items
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <section>

      {/* Page header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>Items</h2>
        {isOwner() && (
          <button
            type="button"
            className="primary"
            style={{ width: 'auto', padding: '8px 20px' }}
            onClick={() => { setShowAdd(v => !v); setNewRows([blankRow()]) }}
          >
            {showAdd ? '✕ Cancel' : '+ Add items'}
          </button>
        )}
      </div>

      {/* ── Add items panel ── */}
      {showAdd && isOwner() && (
        <div className="card">
          <h3 style={{ margin: '0 0 12px' }}>Add new items</h3>
          <form onSubmit={saveAllItems}>
            <div className="items-add-table">
              {/* Header */}
              <div className="items-add-header">
                <span>Name</span>
                <span>Price (₹)</span>
                <span>Unit</span>
                <span>Fav</span>
                <span />
              </div>

              {/* Rows */}
              {newRows.map((row, idx) => (
                <div className="items-add-row" key={row.key}>
                  <input
                    placeholder={`Item ${idx + 1}`}
                    aria-label={`Item name ${idx + 1}`}
                    value={row.name}
                    onChange={e => updateRow(row.key, { name: e.target.value })}
                  />
                  <input
                    type="number" min="0" step="0.01" inputMode="decimal"
                    placeholder="0.00"
                    aria-label={`Price for item ${idx + 1}`}
                    value={row.price}
                    onChange={e => updateRow(row.key, { price: e.target.value })}
                  />
                  <select
                    aria-label={`Unit for item ${idx + 1}`}
                    value={row.unit}
                    onChange={e => updateRow(row.key, { unit: e.target.value })}
                  >
                    {units.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                  <input
                    type="checkbox"
                    aria-label={`Favourite item ${idx + 1}`}
                    checked={row.favourite}
                    onChange={e => updateRow(row.key, { favourite: e.target.checked })}
                    style={{ width: 'auto', minHeight: 'auto', margin: 'auto' }}
                  />
                  <button
                    type="button"
                    aria-label={`Remove row ${idx + 1}`}
                    style={{ padding: '4px 8px', minHeight: 'auto' }}
                    onClick={() => setNewRows(rows =>
                      rows.length > 1 ? rows.filter(r => r.key !== row.key) : rows
                    )}
                  >✕</button>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button
                type="button"
                onClick={() => setNewRows(rows => [...rows, blankRow()])}
              >
                + Add row
              </button>
              <button type="submit" className="primary" disabled={saving}
                style={{ flex: 1 }}>
                {saving ? 'Saving…' : `Save ${newRows.filter(r => r.name.trim()).length || ''} item${newRows.filter(r => r.name.trim()).length !== 1 ? 's' : ''}`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Search */}
      <input
        type="search"
        aria-label="Search items"
        placeholder="Search items…"
        value={search}
        onChange={e => { setSearch(e.target.value); setPage(1) }}
        style={{ marginBottom: 12 }}
      />

      {/* ── Low stock warning ── */}
      {isOwner() && lowStock.length > 0 && (
        <div className="card" role="alert" style={{ borderColor: '#fca5a5', background: '#fff5f5' }}>
          <strong>⚠️ Low stock</strong>
          <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
            {lowStock.map(i => (
              <li key={i.id}>{i.name} — {i.available_qty} {i.unit} remaining</li>
            ))}
          </ul>
        </div>
      )}

      {/* ── Items table ── */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {filtered.length === 0
          ? <p className="muted" style={{ padding: 24, margin: 0 }}>
              {query ? 'No items match your search.' : 'No items yet.'}
            </p>
          : (
            <table className="items-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Price</th>
                  <th>Unit</th>
                  <th>Stock</th>
                  {isOwner() && <th>Pending</th>}
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {pageItems.map(item => {
                  const pending = pendingMap.get(item.id) ?? 0
                  return (
                    <tr key={item.id}>
                      <td>
                        {item.favourite && <span aria-label="Favourite">★ </span>}
                        {item.name}
                      </td>
                      <td>{rupees(item.price_paise)}</td>
                      <td>{item.unit}</td>
                      <td style={{
                        color: item.available_qty <= 5 ? '#c0392b' : 'inherit',
                        fontWeight: item.available_qty <= 5 ? 700 : 400,
                      }}>
                        {item.available_qty}
                      </td>
                      {isOwner() && (
                        <td style={{ color: pending !== 0 ? '#7a5c00' : 'var(--muted)' }}>
                          {pending !== 0 ? `${pending > 0 ? '+' : ''}${pending}` : '—'}
                        </td>
                      )}
                      <td>
                        {isOwner() && (
                          <button
                            type="button"
                            aria-label={`Edit ${item.name}`}
                            onClick={() => openEdit(item)}
                          >
                            Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )
        }
      </div>

      {outbox.length > 0 && (
        <p className="muted" style={{ textAlign: 'center', fontSize: '0.85rem' }}>
          ⏳ {outbox.length} stock change{outbox.length > 1 ? 's' : ''} pending sync
        </p>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 8, flexWrap: 'wrap' }}>
          {/* Build page number list with ellipsis for large page counts.
              If totalPages <= 7: show all numbers [1,2,3,4,5,6,7]
              If totalPages > 7:  show [1,2,3,...,n-2,n-1,n] when near start/end
                                  or  [1,...,p-1,p,p+1,...,n] when in the middle */}
          {(() => {
            const pages: (number | '...')[] = []

            if (totalPages <= 7) {
              // Few pages — show all
              for (let i = 1; i <= totalPages; i++) pages.push(i)
            } else {
              // Always show first and last
              // Show window of 3 around current page
              const start = Math.max(2, page - 1)
              const end   = Math.min(totalPages - 1, page + 1)

              pages.push(1)
              if (start > 2) pages.push('...')
              for (let i = start; i <= end; i++) pages.push(i)
              if (end < totalPages - 1) pages.push('...')
              pages.push(totalPages)
            }

            return pages.map((p, idx) =>
              p === '...'
                ? <span key={`ellipsis-${idx}`} style={{ padding: '0 4px', color: 'var(--muted)' }}>…</span>
                : (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPage(p)}
                    aria-label={`Page ${p}`}
                    aria-current={p === page ? 'page' : undefined}
                    style={{
                      minHeight: 'auto',
                      padding: '6px 11px',
                      background: p === page ? 'var(--green)' : undefined,
                      color: p === page ? '#fff' : undefined,
                      fontWeight: p === page ? 700 : 400,
                      borderRadius: 6,
                    }}
                  >
                    {p}
                  </button>
                )
            )
          })()}
          <span style={{ fontSize: '0.8rem', color: 'var(--muted)', marginLeft: 8 }}>
            {filtered.length} items
          </span>
        </div>
      )}

      {/* ── Edit modal ── */}
      {editState && (
        <div className="modal-backdrop" role="dialog" aria-modal="true"
          aria-label={`Edit ${editState.item.name}`}>
          <div className="modal-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ margin: 0 }}>Edit item</h3>
              <button type="button" aria-label="Close" onClick={() => setEditState(null)}
                style={{ minHeight: 'auto', padding: '4px 10px' }}>✕</button>
            </div>

            <form onSubmit={saveEdit}>

              {/* Item details */}
              <label className="modal-label">Name
                <input
                  value={editState.name}
                  onChange={e => setEditState(s => s && ({ ...s, name: e.target.value }))}
                  required
                />
              </label>

              <label className="modal-label">Price (₹)
                <input
                  type="number" min="0" step="0.01" inputMode="decimal"
                  value={editState.price}
                  onChange={e => setEditState(s => s && ({ ...s, price: e.target.value }))}
                  required
                />
              </label>

              <label className="modal-label">Unit
                <select
                  value={editState.unit}
                  onChange={e => setEditState(s => s && ({ ...s, unit: e.target.value }))}
                >
                  {units.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                <input
                  type="checkbox"
                  checked={editState.favourite}
                  onChange={e => setEditState(s => s && ({ ...s, favourite: e.target.checked }))}
                  style={{ width: 'auto', minHeight: 'auto' }}
                />
                Show in favourites grid
              </label>

              {/* Stock adjustment */}
              <div style={{ borderTop: '1px solid var(--line)', paddingTop: 14, marginBottom: 14 }}>
                <p style={{ margin: '0 0 8px', fontWeight: 600, fontSize: '0.9rem' }}>
                  Stock adjustment
                </p>
                <p className="muted" style={{ margin: '0 0 10px', fontSize: '0.8rem' }}>
                  Current: {editState.item.available_qty} {editState.item.unit}
                  {(pendingMap.get(editState.item.id) ?? 0) !== 0 &&
                    ` · Pending: ${pendingMap.get(editState.item.id)! > 0 ? '+' : ''}${pendingMap.get(editState.item.id)}`}
                </p>

                <div style={{ display: 'flex', gap: 16, marginBottom: 10 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input type="radio" name="stockType" value="restock"
                      checked={editState.stockType === 'restock'}
                      onChange={() => setEditState(s => s && ({ ...s, stockType: 'restock' }))}
                      style={{ width: 'auto', minHeight: 'auto' }}
                    />
                    Restock (add)
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input type="radio" name="stockType" value="correction"
                      checked={editState.stockType === 'correction'}
                      onChange={() => setEditState(s => s && ({ ...s, stockType: 'correction' }))}
                      style={{ width: 'auto', minHeight: 'auto' }}
                    />
                    Correction (remove)
                  </label>
                </div>

                <input
                  type="number" min="0" step="0.1" inputMode="decimal"
                  placeholder={`Quantity in ${editState.unit} (optional)`}
                  aria-label="Stock quantity change"
                  value={editState.stockQty}
                  onChange={e => setEditState(s => s && ({ ...s, stockQty: e.target.value }))}
                />
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={() => setEditState(null)} style={{ flex: 1 }}>
                  Cancel
                </button>
                <button type="submit" className="primary" disabled={saving} style={{ flex: 2 }}>
                  {saving ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </section>
  )
}
