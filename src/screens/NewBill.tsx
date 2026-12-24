import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { db, type Item, type Bill } from '../db'
import { shopId } from '../data'
import UpiQr from '../components/UpiQr'

const rupees = (p: number) => `₹${(p / 100).toFixed(2)}`
type Row = { key: string; itemId: string; qty: string }
const newRow = (itemId = ''): Row => ({ key: crypto.randomUUID(), itemId, qty: '1' })
const payModes = [['cash', '💵', 'Cash'], ['upi', '📱', 'UPI'], ['credit', '📒', 'Credit']] as const

export default function NewBill() {
  const navigate = useNavigate()
  const items = useLiveQuery(() => db.items.filter(i => i.shop_id === shopId()).toArray(), []) ?? []
  const customers = useLiveQuery(() => db.customers.filter(c => c.shop_id === shopId()).toArray(), []) ?? []
  const [rows, setRows] = useState<Row[]>([newRow()])
  const [search, setSearch] = useState('')
  const [discount, setDiscount] = useState('')
  const [mode, setMode] = useState<Bill['payment_mode']>('cash')
  const [choice, setChoice] = useState('') // '', 'new' or a customer id
  const [custName, setCustName] = useState('')
  const [phone, setPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const addRowRef = useRef<HTMLButtonElement>(null)
  const focusRow = useRef('') // key of the row whose item list should get focus

  const find = (id: string): Item | undefined => items.find(i => i.id === id)
  const amount = (r: Row) => Math.round((find(r.itemId)?.price_paise ?? 0) * (Number(r.qty) || 0))

  const query = search.trim().toLowerCase()
  const quickPicks = items.filter(i => query ? i.name.toLowerCase().includes(query) : i.favourite)

  const filled = rows.filter(r => r.itemId !== '')
  const subtotal = filled.reduce((sum, r) => sum + amount(r), 0)
  const discountPaise = Math.min(subtotal, Math.max(0, Math.round((Number(discount) || 0) * 100)))
  const total = subtotal - discountPaise

  const customerOk = mode !== 'credit'
    || (choice === 'new' ? custName.trim() !== '' && phone.length === 10 : choice !== '')
  const valid = filled.length > 0 && filled.every(r => find(r.itemId) && Number(r.qty) > 0)
    && customerOk

  const update = (key: string, change: Partial<Row>) =>
    setRows(rs => rs.map(r => r.key === key ? { ...r, ...change } : r))

  const addItem = (itemId: string) => {
    setRows(rs => {
      const same = rs.find(r => r.itemId === itemId)
      if (same) return rs.map(r => r === same ? { ...r, qty: String(Number(r.qty) + 1) } : r)
      return [...rs.filter(r => r.itemId !== ''), newRow(itemId)]
    })
    setSearch('')
    // the clicked search result may disappear, so keep focus on the search box
    if (query) searchRef.current?.focus()
  }

  const addRow = () => {
    const row = newRow()
    focusRow.current = row.key
    setRows(rs => [...rs, row])
  }

  const removeRow = (key: string) => {
    setRows(rs => rs.filter(r => r.key !== key))
    addRowRef.current?.focus()
  }

  async function save() {
    const isNew = mode === 'credit' && choice === 'new'
    if (isNew && customers.some(c => c.phone === phone))
      return alert('This phone number already exists. Choose that customer from the list.')

    setSaving(true)
    const id = crypto.randomUUID()
    const now = new Date().toISOString()
    try {
      await db.transaction('rw', db.customers, db.bills, async () => {
        let customerId: string | null = mode === 'credit' ? choice : null
        if (isNew) {
          customerId = crypto.randomUUID()
          await db.customers.add({
            id: customerId, shop_id: shopId(), name: custName.trim(),
            phone, created_at: now, not_synced: 1,
          })
        }
        await db.bills.add({
          id,
          shop_id: shopId(),
          customer_id: customerId,
          lines: filled.map(r => {
            const item = find(r.itemId)!
            return {
              item_id: item.id, name: item.name, unit: item.unit,
              price_paise: item.price_paise, quantity: Number(r.qty),
            }
          }),
          discount_paise: discountPaise,
          total_paise: total,
          payment_mode: mode,
          created_by: localStorage.getItem('userId') ?? '',
          created_at: now,
          not_synced: 1,
        })
      })
      navigate(`/bill/${id}`)
    } catch (err) {
      alert((err as Error).message)
      setSaving(false)
    }
  }

  return (
    <section>
      <h2>New bill</h2>

      <input ref={searchRef} type="search" aria-label="Search items" placeholder="Search items"
        value={search} onChange={e => setSearch(e.target.value)} />

      <div className="grid">
        {quickPicks.map(i => (
          <button type="button" key={i.id} onClick={() => addItem(i.id)}>{i.name}</button>
        ))}
      </div>

      {items.length === 0 && <p>No items yet. Add them on the Items screen.</p>}
      {items.length > 0 && query && quickPicks.length === 0 && <p>No matching items.</p>}

      <div className="sheet">
        <table>
          <thead>
            <tr>
              <th>Sl no</th><th>Item</th><th>Quantity</th><th>Unit</th>
              <th>Price</th><th>Total price</th><th aria-label="Remove" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, index) => {
              const item = find(r.itemId)
              return (
                <tr key={r.key}>
                  <td>{index + 1}</td>
                  <td>
                    <select value={r.itemId} aria-label={`Item, row ${index + 1}`}
                      ref={el => {
                        if (el && focusRow.current === r.key) { el.focus(); focusRow.current = '' }
                      }}
                      onChange={e => update(r.key, { itemId: e.target.value })}>
                      <option value="">Select item</option>
                      {items.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
                    </select>
                  </td>
                  <td>
                    <input type="number" min="0" inputMode="decimal" value={r.qty}
                      step={item?.unit === 'kg' || item?.unit === 'litre' ? 0.1 : 1}
                      aria-label={`Quantity, row ${index + 1}`}
                      onChange={e => update(r.key, { qty: e.target.value })} />
                  </td>
                  <td>{item?.unit ?? ''}</td>
                  <td>{item ? rupees(item.price_paise) : ''}</td>
                  <td>{item ? rupees(amount(r)) : ''}</td>
                  <td>
                    <button type="button"
                      aria-label={item ? `Remove ${item.name}, row ${index + 1}` : `Remove row ${index + 1}`}
                      onClick={() => removeRow(r.key)}>✕</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <button ref={addRowRef} type="button" onClick={addRow}>+ Add item</button>

      <p>
        <label>Discount (₹) <input type="number" min="0" step="0.01" value={discount}
          onChange={e => setDiscount(e.target.value)} /></label>
      </p>
      <p>Price before discount: {rupees(subtotal)}</p>
      <p>Discount: − {rupees(discountPaise)}</p>
      <p><strong>Final price: {rupees(total)}</strong></p>

      <fieldset className="pay">
        <legend>Payment mode</legend>
        {payModes.map(([value, icon, label]) => (
          <label key={value}>
            <input type="radio" name="mode" checked={mode === value}
              onChange={() => setMode(value)} />
            <span><span aria-hidden="true">{icon}</span>{label}</span>
          </label>
        ))}
      </fieldset>

      {mode === 'credit' && (
        <>
          <p>
            <label>Customer{' '}
              <select value={choice} onChange={e => setChoice(e.target.value)}>
                <option value="">Select customer</option>
                <option value="new">+ New customer</option>
                {customers.map(c => (
                  <option key={c.id} value={c.id}>{c.name}{c.phone ? ` (${c.phone})` : ''}</option>
                ))}
              </select>
            </label>
          </p>
          {choice === 'new' && (
            <>
              <p>
                <label>Customer name{' '}
                  <input value={custName} onChange={e => setCustName(e.target.value)} />
                </label>
              </p>
              <p>
                <label>Phone no{' '}
                  <input type="tel" inputMode="numeric" value={phone}
                    onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} />
                </label>
              </p>
            </>
          )}
        </>
      )}

      <p role="status">
        {valid ? ''
          : filled.length === 0 ? 'Select an item.'
          : !customerOk ? 'For credit, choose a customer or enter a name and 10-digit phone.'
          : 'Check the item quantities.'}
      </p>

      {mode === 'upi' && total > 0 && <UpiQr key={total} paise={total} />}

      <button type="button" className="primary" disabled={!valid || saving} onClick={save}>Save bill</button>
    </section>
  )
}