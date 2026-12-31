import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Item, type Bill, itemDisplayName } from '../db'
import { getCachedShopCreditLimit } from '../creditLimit'

const rupees = (p: number) => `₹${p.toFixed(2)}`
type Row = { key: string; itemId: string; qty: string; price: string }

interface EditBillProps {
  bill: Bill
  onSave: () => void
  onCancel: () => void
}

export default function EditBill({ bill, onSave, onCancel }: EditBillProps) {
  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? []
  const brands = useLiveQuery(() => db.brands.toArray(), []) ?? []
  const varieties = useLiveQuery(() => db.varieties.toArray(), []) ?? []
  const items = useLiveQuery(() => db.items.toArray(), []) ?? []
  const creditData = useLiveQuery(async () => {
    if (bill.payment_mode !== 'credit' || !bill.customer_id) return null
    const [creditBills, repayments] = await Promise.all([
      db.bills.where('payment_mode').equals('credit').toArray(),
      db.repayments.toArray(),
    ])
    return creditBills.filter(entry => entry.customer_id === bill.customer_id)
        .reduce((sum, entry) => sum + entry.total, 0)
      - repayments.filter(entry => entry.customer_id === bill.customer_id)
        .reduce((sum, entry) => sum + entry.amount, 0)
  }, [bill.customer_id, bill.payment_mode])

  const [rows, setRows] = useState<Row[]>(
    bill.lines.map(line => ({
      key: crypto.randomUUID(),
      itemId: line.item_id,
      qty: String(line.quantity),
      price: String(line.price),
    }))
  )
  const [discount, setDiscount] = useState(String(bill.discount))
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const addRowRef = useRef<HTMLButtonElement>(null)
  const focusRow = useRef('')

  const getDisplayName = (item: Item) => itemDisplayName(item, categories, brands, varieties)
  const find = (id: string): Item | undefined => items.find(i => i.id === id)
  const lineTotal = (r: Row) => parseFloat(((Number(r.price) || 0) * (Number(r.qty) || 0)).toFixed(2))

  const query = search.trim().toLowerCase()
  const quickPicks = items.filter(i =>
    query ? getDisplayName(i).toLowerCase().includes(query) : false
  )

  const filled = rows.filter(r => r.itemId !== '')
  const subtotal = parseFloat(filled.reduce((sum, r) => sum + lineTotal(r), 0).toFixed(2))
  const discountAmt = parseFloat(Math.min(subtotal, Math.max(0, Number(discount) || 0)).toFixed(2))
  const total = parseFloat((subtotal - discountAmt).toFixed(2))

  const creditLimit = getCachedShopCreditLimit()
  const creditLimitCheckLoading = bill.payment_mode === 'credit' && !!bill.customer_id
    && creditLimit !== null && creditData === undefined
  const currentCredit = creditData ?? 0
  const projectedCredit = Number((currentCredit - bill.total + total).toFixed(2))
  const creditLimitExceeded = bill.payment_mode === 'credit' && !!bill.customer_id
    && creditLimit !== null && creditData !== undefined
    && projectedCredit > creditLimit && projectedCredit > currentCredit

  const valid = filled.length > 0
    && filled.every(r => find(r.itemId) && Number(r.qty) > 0 && Number(r.price) > 0)
    && !creditLimitCheckLoading && !creditLimitExceeded

  const update = (key: string, change: Partial<Row>) =>
    setRows(rs => rs.map(r => r.key === key ? { ...r, ...change } : r))

  const addItem = (itemId: string) => {
    setRows(rs => {
      const same = rs.find(r => r.itemId === itemId)
      if (same) return rs.map(r => r === same ? { ...r, qty: String(Number(r.qty) + 1) } : r)
      const item = items.find(i => i.id === itemId)
      if (!item) return rs
      return [...rs.filter(r => r.itemId !== ''), {
        key: crypto.randomUUID(),
        itemId,
        qty: '1',
        price: String(item.price),
      }]
    })
    setSearch('')
    if (query) searchRef.current?.focus()
  }

  const addRow = () => {
    const row = { key: crypto.randomUUID(), itemId: '', qty: '1', price: '' }
    focusRow.current = row.key
    setRows(rs => [...rs, row])
  }

  const removeRow = (key: string) => {
    setRows(rs => rs.filter(r => r.key !== key))
    addRowRef.current?.focus()
  }

  async function save() {
    if (!valid) return
    setSaving(true)
    const now = new Date().toISOString()
    const userId = localStorage.getItem('userId') ?? ''
    
    try {
      const updatedBill = {
        ...bill,
        lines: filled.map(r => ({
          item_id: r.itemId,
          name: getDisplayName(find(r.itemId)!),
          unit: find(r.itemId)!.selling_unit,
          price: Number(r.price),
          quantity: Number(r.qty),
        })),
        discount: discountAmt,
        total,
        is_edited: 1,
        edited_at: now,
        edited_by: userId,
        not_synced: 1,
      }
      
      await db.bills.put(updatedBill)
      
      // Force a small delay to ensure DB write completes
      await new Promise(resolve => setTimeout(resolve, 100))
      
      // Verify the bill was saved
      const saved = await db.bills.get(bill.id)
      if (!saved) {
        throw new Error('Bill was not saved to database')
      }
      
      setSaving(false)
      onSave()
    } catch (err) {
      alert((err as Error).message)
      setSaving(false)
    }
  }

  return (
    <section className="edit-bill">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h3 style={{ margin: 0 }}>Edit bill</h3>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="secondary" onClick={onCancel} style={{ width: 'auto', padding: '8px 16px' }}>
            ✕ Cancel
          </button>
        </div>
      </div>

      {/* Search & add items */}
      <div style={{ marginBottom: 16 }}>
        <input ref={searchRef} type="search" placeholder="Search items to add" value={search}
          onChange={e => setSearch(e.target.value)} style={{ marginBottom: 8 }} />
        {query && quickPicks.length > 0 && (
          <div className="grid" style={{ marginBottom: 12 }}>
            {quickPicks.map(i => (
              <button type="button" key={i.id} onClick={() => addItem(i.id)} style={{ fontSize: '0.9rem', padding: '6px 12px' }}>
                {getDisplayName(i)}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bill lines table */}
      <div className="sheet" style={{ marginBottom: 16 }}>
        <table>
          <thead>
            <tr>
              <th>Sl no</th><th>Item</th><th>Qty</th><th>Unit</th>
              <th>Price</th><th>Total</th><th aria-label="Remove" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, index) => {
              const item = find(r.itemId)
              const name = item ? getDisplayName(item) : ''
              return (
                <tr key={r.key}>
                  <td>{index + 1}</td>
                  <td>
                    <select value={r.itemId} aria-label={`Item, row ${index + 1}`}
                      ref={el => { if (el && focusRow.current === r.key) { el.focus(); focusRow.current = '' } }}
                      onChange={e => update(r.key, { itemId: e.target.value, price: String(find(e.target.value)?.price ?? '') })}>
                      <option value="">Select item</option>
                      {items.map(i => <option key={i.id} value={i.id}>{getDisplayName(i)}</option>)}
                    </select>
                  </td>
                  <td>
                    <input type="number" min="0" inputMode="decimal" value={r.qty}
                      step={item?.selling_unit === 'kg' || item?.selling_unit === 'litre' ? 0.1 : 1}
                      aria-label={`Quantity, row ${index + 1}`}
                      onChange={e => update(r.key, { qty: e.target.value })} />
                  </td>
                  <td>{item?.selling_unit ?? ''}</td>
                  <td>
                    <input type="number" min="0" step="0.01" inputMode="decimal" value={r.price}
                      aria-label={`Price, row ${index + 1}`}
                      onChange={e => update(r.key, { price: e.target.value })} style={{ width: '80px' }} />
                  </td>
                  <td>{item ? rupees(lineTotal(r)) : ''}</td>
                  <td>
                    <button type="button"
                      aria-label={name ? `Remove ${name}, row ${index + 1}` : `Remove row ${index + 1}`}
                      onClick={() => removeRow(r.key)}>✕</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <button ref={addRowRef} type="button" onClick={addRow} style={{ marginBottom: 16 }}>+ Add item</button>

      {/* Discount & totals */}
      <div style={{ marginBottom: 16 }}>
        <p><label>Discount (₹) <input type="number" min="0" step="0.01" value={discount}
          onChange={e => setDiscount(e.target.value)} style={{ width: '100px' }} /></label></p>
        <p>Price before discount: {rupees(subtotal)}</p>
        <p>Discount: − {rupees(discountAmt)}</p>
        <p><strong>New total: {rupees(total)}</strong></p>
      </div>
      {creditLimitCheckLoading && (
        <p role="status" style={{ color: 'var(--muted)' }}>
          Loading the customer's balance to check the credit limit…
        </p>
      )}
      {creditLimitExceeded && creditLimit !== null && (
        <p className="form-error" role="alert">
          Credit limit is {rupees(creditLimit)}. This change would bring the customer's outstanding balance to {rupees(projectedCredit)}.
        </p>
      )}

      {/* Action buttons */}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="primary" onClick={save} disabled={!valid || saving}
          style={{ width: 'auto', padding: '10px 24px' }}>
          {saving ? 'Saving…' : '💾 Save Changes'}
        </button>
        <button type="button" className="secondary" onClick={onCancel}
          style={{ width: 'auto', padding: '10px 24px' }}>
          Cancel
        </button>
      </div>
    </section>
  )
}
