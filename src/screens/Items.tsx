import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Item, itemDisplayName } from '../db'
import { supabase } from '../data'
import { notifyStockUpdated } from '../notify'
import SelectOrAdd from '../components/SelectOrAdd'

const rupees = (p: number) => `₹${p.toFixed(2)}`
const isOwner = () => localStorage.getItem('role') === 'owner'

type EditState = {
  item: Item
  category_id: string
  brand_id: string
  variety_id: string
  is_loose: boolean
  pack_qty: string
  pack_unit: string
  selling_unit: string
  price: string
  favourite: boolean
  stockQty: string
  stockType: 'restock' | 'correction'
}

type AddState = {
  category_id: string
  brand_id: string
  variety_id: string
  is_loose: boolean
  pack_qty: string
  pack_unit: string
  selling_unit: string
  price: string
  favourite: boolean
}

const blankAdd = (): AddState => ({
  category_id: '', brand_id: '', variety_id: '',
  is_loose: false,
  pack_qty: '', pack_unit: '', selling_unit: 'packet',
  price: '', favourite: false,
})

const PACK_UNITS = ['g', 'kg', 'ml', 'litre', 'sticks', 'piece']
const SELLING_UNITS = ['packet', 'kg', 'litre', 'piece']

export default function Items() {
  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? []
  const brands = useLiveQuery(() => db.brands.toArray(), []) ?? []
  const varieties = useLiveQuery(() => db.varieties.toArray(), []) ?? []
  const items = useLiveQuery(() => db.items.toArray(), []) ?? []
  const outbox = useLiveQuery(() => db.stockOutbox.toArray(), []) ?? []

  const [showAdd, setShowAdd] = useState(false)
  const [addState, setAddState] = useState<AddState>(blankAdd())
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 10
  const [editState, setEditState] = useState<EditState | null>(null)

  const pendingMap = new Map<string, number>()
  for (const entry of outbox) {
    pendingMap.set(entry.item_id, (pendingMap.get(entry.item_id) ?? 0) + entry.quantity)
  }

  const displayName = (item: Item) => itemDisplayName(item, categories, brands, varieties)

  // Filter varieties by selected category
  const addVarieties = varieties.filter(v => v.category_id === addState.category_id)
  const editVarieties = editState ? varieties.filter(v => v.category_id === editState.category_id) : []

  // ── Helpers to create new lookup entries ──────────────────────────────────

  async function addCategory(name: string): Promise<string> {
    const id = crypto.randomUUID()
    const { error } = await supabase.from('categories').insert({ id, name })
    if (error) throw new Error(error.message)
    await db.categories.put({ id, name })
    return id
  }

  async function addBrand(name: string): Promise<string> {
    const id = crypto.randomUUID()
    const { error } = await supabase.from('brands').insert({ id, name })
    if (error) throw new Error(error.message)
    await db.brands.put({ id, name })
    return id
  }

  async function addVariety(name: string, category_id: string): Promise<string> {
    if (!category_id) throw new Error('Select a category first.')
    const id = crypto.randomUUID()
    const { error } = await supabase.from('varieties').insert({ id, category_id, name })
    if (error) throw new Error(error.message)
    await db.varieties.put({ id, category_id, name })
    return id
  }

  // ── Add item ──────────────────────────────────────────────────────────────

  async function saveAdd(e: { preventDefault(): void }) {
    e.preventDefault()
    if (!addState.category_id) return alert('Select a category.')
    
    setSaving(true)
    try {
      let brandId = addState.brand_id
      
      // If loose item, use/create "Loose" brand automatically
      if (addState.is_loose) {
        let looseBrand = brands.find(b => b.name === 'Loose')
        if (!looseBrand) {
          brandId = await addBrand('Loose')
        } else {
          brandId = looseBrand.id
        }
      } else {
        // For packed items, brand is required
        if (!brandId) return alert('Select a brand.')
      }
      
      const price = parseFloat(Number(addState.price).toFixed(2))
      if (price <= 0) return alert('Enter a price.')

      await db.items.add({
        id: crypto.randomUUID(),
        category_id: addState.category_id,
        brand_id: brandId,
        variety_id: addState.variety_id || null,
        pack_qty: addState.is_loose ? null : (addState.pack_qty ? parseFloat(addState.pack_qty) : null),
        pack_unit: addState.is_loose ? null : (addState.pack_unit || null),
        selling_unit: addState.is_loose ? 'kg' : addState.selling_unit,
        price,
        favourite: addState.favourite,
        available_qty: 0,
        not_synced: 1,
      })
      setAddState(blankAdd())
      setShowAdd(false)
    } catch (err) {
      alert((err as Error).message)
    }
    setSaving(false)
  }

  // ── Edit item ──────────────────────────────────────────────────────────────

  function openEdit(item: Item) {
    const isLoose = item.pack_qty == null
    setEditState({
      item,
      category_id: item.category_id,
      brand_id: item.brand_id,
      variety_id: item.variety_id ?? '',
      is_loose: isLoose,
      pack_qty: item.pack_qty != null ? String(item.pack_qty) : '',
      pack_unit: item.pack_unit ?? '',
      selling_unit: item.selling_unit,
      price: String(item.price),
      favourite: item.favourite,
      stockQty: '',
      stockType: 'restock',
    })
  }

  async function saveEdit(e: { preventDefault(): void }) {
    e.preventDefault()
    if (!editState) return
    const price = parseFloat(Number(editState.price).toFixed(2))
    if (!editState.category_id || price <= 0)
      return alert('Select category and enter a price.')

    setSaving(true)
    try {
      let brandId = editState.brand_id
      
      // If loose item, use/create "Loose" brand automatically
      if (editState.is_loose) {
        let looseBrand = brands.find(b => b.name === 'Loose')
        if (!looseBrand) {
          brandId = await addBrand('Loose')
        } else {
          brandId = looseBrand.id
        }
      } else {
        // For packed items, brand is required
        if (!brandId) return alert('Select a brand.')
      }

      await db.items.put({
        ...editState.item,
        category_id: editState.category_id,
        brand_id: brandId,
        variety_id: editState.variety_id || null,
        pack_qty: editState.is_loose ? null : (editState.pack_qty ? parseFloat(editState.pack_qty) : null),
        pack_unit: editState.is_loose ? null : (editState.pack_unit || null),
        selling_unit: editState.is_loose ? 'kg' : editState.selling_unit,
        price,
        favourite: editState.favourite,
        not_synced: 1,
      })

      const qty = Number(editState.stockQty)
      if (editState.stockQty && qty > 0) {
        const finalQty = editState.stockType === 'restock' ? qty : -qty
        await db.stockOutbox.add({
          id: crypto.randomUUID(),
          item_id: editState.item.id,
          quantity: finalQty,
        })
        notifyStockUpdated(displayName(editState.item), finalQty, editState.selling_unit)
      }
      setEditState(null)
    } catch (err) {
      alert((err as Error).message)
    }
    setSaving(false)
  }

  // ── Pagination + search ────────────────────────────────────────────────────

  const lowStock = items.filter(i => i.available_qty <= 5)
  const query = search.trim().toLowerCase()
  const filtered = query
    ? items.filter(i => displayName(i).toLowerCase().includes(query))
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
          <button type="button" className="primary" style={{ width: 'auto', padding: '8px 20px' }}
            onClick={() => { setShowAdd(v => !v); setAddState(blankAdd()) }}>
            {showAdd ? '✕ Cancel' : '+ Add item'}
          </button>
        )}
      </div>

      {/* ── Add item panel ── */}
      {showAdd && isOwner() && (
        <div className="card">
          <h3 style={{ margin: '0 0 16px' }}>Add new item</h3>
          <form onSubmit={saveAdd}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>

            <SelectOrAdd label="Category" required value={addState.category_id}
              options={categories}
              onChange={id => setAddState(s => ({ ...s, category_id: id, variety_id: '' }))}
              onAdd={addCategory} />

            {!addState.is_loose && (
              <SelectOrAdd label="Brand" required value={addState.brand_id}
                options={brands}
                onChange={id => setAddState(s => ({ ...s, brand_id: id }))}
                onAdd={addBrand} />
            )}

            <SelectOrAdd label="Variety" value={addState.variety_id}
              options={addVarieties}
              onChange={id => setAddState(s => ({ ...s, variety_id: id }))}
              onAdd={name => addVariety(name, addState.category_id)}
              disabled={!addState.category_id} />

              <label className="modal-label">Price (₹) *
                <input type="number" min="0" step="0.01" inputMode="decimal"
                  placeholder="0.00" value={addState.price}
                  onChange={e => setAddState(s => ({ ...s, price: e.target.value }))} />
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, alignSelf: 'center' }}>
                <input type="checkbox" checked={addState.is_loose}
                  onChange={e => setAddState(s => ({ ...s, is_loose: e.target.checked, pack_qty: '', pack_unit: '' }))}
                  style={{ width: 'auto', minHeight: 'auto' }} />
                Loose item (sold by weight/volume)
              </label>

              {!addState.is_loose && (
                <>
                  <label className="modal-label">Pack quantity
                    <input type="number" min="0" step="0.1" inputMode="decimal"
                      placeholder="e.g. 500 or 1"
                      value={addState.pack_qty}
                      onChange={e => setAddState(s => ({ ...s, pack_qty: e.target.value }))} />
                  </label>
                  <label className="modal-label">Pack unit
                    <select value={addState.pack_unit}
                      onChange={e => setAddState(s => ({ ...s, pack_unit: e.target.value }))}>
                      <option value="">None</option>
                      {PACK_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </label>
                  <label className="modal-label">Selling unit *
                    <select value={addState.selling_unit}
                      onChange={e => setAddState(s => ({ ...s, selling_unit: e.target.value }))}>
                      {SELLING_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </label>
                </>
              )}

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, alignSelf: 'end', marginBottom: 16 }}>
                <input type="checkbox" checked={addState.favourite}
                  onChange={e => setAddState(s => ({ ...s, favourite: e.target.checked }))}
                  style={{ width: 'auto', minHeight: 'auto' }} />
                Show in favourites
              </label>
            </div>

            <button type="submit" className="primary" disabled={saving}
              style={{ width: 'auto', padding: '10px 24px' }}>
              {saving ? 'Saving…' : 'Add item'}
            </button>
          </form>
        </div>
      )}

      {/* Search */}
      <input type="search" aria-label="Search items" placeholder="Search items…"
        value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
        style={{ marginBottom: 12 }} />

      {/* Low stock warning */}
      {isOwner() && lowStock.length > 0 && (
        <div className="card" role="alert" style={{ borderColor: '#fca5a5', background: '#fff5f5' }}>
          <strong>⚠️ Low stock</strong>
          <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
            {lowStock.map(i => (
              <li key={i.id}>{displayName(i)} — {i.available_qty} {i.selling_unit} remaining</li>
            ))}
          </ul>
        </div>
      )}

      {/* Items table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {filtered.length === 0
          ? <p className="muted" style={{ padding: 24, margin: 0 }}>
              {query ? 'No items match your search.' : 'No items yet.'}
            </p>
          : (
            <table className="items-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Price</th>
                  <th>Selling unit</th>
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
                        {displayName(item)}
                      </td>
                      <td>{rupees(item.price)}</td>
                      <td>{item.selling_unit}</td>
                      <td style={{
                        color: item.available_qty <= 5 ? '#c0392b' : 'inherit',
                        fontWeight: item.available_qty <= 5 ? 700 : 400,
                      }}>{item.available_qty}</td>
                      {isOwner() && (
                        <td style={{ color: pending !== 0 ? '#7a5c00' : 'var(--muted)' }}>
                          {pending !== 0 ? `${pending > 0 ? '+' : ''}${pending}` : '—'}
                        </td>
                      )}
                      <td>
                        {isOwner() && (
                          <button type="button" aria-label={`Edit ${displayName(item)}`}
                            onClick={() => openEdit(item)}>Edit</button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
      </div>

      {outbox.length > 0 && (
        <p className="muted" style={{ textAlign: 'center', fontSize: '0.85rem' }}>
          ⏳ {outbox.length} stock change{outbox.length > 1 ? 's' : ''} pending sync
        </p>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 8, flexWrap: 'wrap' }}>
          {(() => {
            const pages: (number | '...')[] = []
            if (totalPages <= 7) {
              for (let i = 1; i <= totalPages; i++) pages.push(i)
            } else {
              const start = Math.max(2, page - 1)
              const end = Math.min(totalPages - 1, page + 1)
              pages.push(1)
              if (start > 2) pages.push('...')
              for (let i = start; i <= end; i++) pages.push(i)
              if (end < totalPages - 1) pages.push('...')
              pages.push(totalPages)
            }
            return pages.map((p, idx) =>
              p === '...'
                ? <span key={`e-${idx}`} style={{ padding: '0 4px', color: 'var(--muted)' }}>…</span>
                : (
                  <button key={p} type="button" onClick={() => setPage(p)}
                    aria-label={`Page ${p}`} aria-current={p === page ? 'page' : undefined}
                    style={{
                      minHeight: 'auto', padding: '6px 11px', borderRadius: 6,
                      background: p === page ? 'var(--green)' : undefined,
                      color: p === page ? '#fff' : undefined,
                      fontWeight: p === page ? 700 : 400,
                    }}>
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

      {/* Edit modal */}
      {editState && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ margin: 0 }}>Edit item</h3>
              <button type="button" aria-label="Close" onClick={() => setEditState(null)}
                style={{ minHeight: 'auto', padding: '4px 10px' }}>✕</button>
            </div>
            <form onSubmit={saveEdit}>
              <SelectOrAdd label="Category" required value={editState.category_id}
                options={categories}
                onChange={id => setEditState(s => s && ({ ...s, category_id: id, variety_id: '' }))}
                onAdd={addCategory} />
              {!editState.is_loose && (
                <SelectOrAdd label="Brand" required value={editState.brand_id}
                  options={brands}
                  onChange={id => setEditState(s => s && ({ ...s, brand_id: id }))}
                  onAdd={addBrand} />
              )}
              <SelectOrAdd label="Variety" value={editState.variety_id}
                options={editVarieties}
                onChange={id => setEditState(s => s && ({ ...s, variety_id: id }))}
                onAdd={name => addVariety(name, editState.category_id)}
                disabled={!editState.category_id} />
              <label className="modal-label">Price (₹)
                <input type="number" min="0" step="0.01" inputMode="decimal"
                  value={editState.price}
                  onChange={e => setEditState(s => s && ({ ...s, price: e.target.value }))} required />
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                <input type="checkbox" checked={editState.is_loose}
                  onChange={e => setEditState(s => s && ({ ...s, is_loose: e.target.checked, pack_qty: '', pack_unit: '' }))}
                  style={{ width: 'auto', minHeight: 'auto' }} />
                Loose item (sold by weight/volume)
              </label>

              {!editState.is_loose && (
                <>
                  <label className="modal-label">Pack quantity
                    <input type="number" min="0" step="0.1" inputMode="decimal"
                      placeholder="Blank = loose"
                      value={editState.pack_qty}
                      onChange={e => setEditState(s => s && ({ ...s, pack_qty: e.target.value }))} />
                  </label>
                  <label className="modal-label">Pack unit
                    <select value={editState.pack_unit}
                      onChange={e => setEditState(s => s && ({ ...s, pack_unit: e.target.value }))}>
                      <option value="">None</option>
                      {PACK_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </label>
                  <label className="modal-label">Selling unit
                    <select value={editState.selling_unit}
                      onChange={e => setEditState(s => s && ({ ...s, selling_unit: e.target.value }))}>
                      {SELLING_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </label>
                </>
              )}
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                <input type="checkbox" checked={editState.favourite}
                  onChange={e => setEditState(s => s && ({ ...s, favourite: e.target.checked }))}
                  style={{ width: 'auto', minHeight: 'auto' }} />
                Show in favourites grid
              </label>

              {/* Stock adjustment */}
              <div style={{ borderTop: '1px solid var(--line)', paddingTop: 14, marginBottom: 14 }}>
                <p style={{ margin: '0 0 8px', fontWeight: 600, fontSize: '0.9rem' }}>Stock adjustment</p>
                <p className="muted" style={{ margin: '0 0 10px', fontSize: '0.8rem' }}>
                  Current: {editState.item.available_qty} {editState.selling_unit}
                </p>
                <div style={{ display: 'flex', gap: 16, marginBottom: 10 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input type="radio" name="stockType" value="restock"
                      checked={editState.stockType === 'restock'}
                      onChange={() => setEditState(s => s && ({ ...s, stockType: 'restock' }))}
                      style={{ width: 'auto', minHeight: 'auto' }} />
                    Restock (add)
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input type="radio" name="stockType" value="correction"
                      checked={editState.stockType === 'correction'}
                      onChange={() => setEditState(s => s && ({ ...s, stockType: 'correction' }))}
                      style={{ width: 'auto', minHeight: 'auto' }} />
                    Correction (remove)
                  </label>
                </div>
                <input type="number" min="0" step="0.1" inputMode="decimal"
                  placeholder={`Quantity in ${editState.selling_unit} (optional)`}
                  value={editState.stockQty}
                  onChange={e => setEditState(s => s && ({ ...s, stockQty: e.target.value }))} />
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={() => setEditState(null)} style={{ flex: 1 }}>Cancel</button>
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
