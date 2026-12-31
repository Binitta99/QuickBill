import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { db, type Item, type Bill, itemDisplayName } from '../db'
import UpiQr from '../components/UpiQr'
import { getCachedShopCreditLimit } from '../creditLimit'

const rupees = (p: number) => `₹${p.toFixed(2)}`
type Row = { key: string; itemId: string; qty: string }
const newRow = (itemId = ''): Row => ({ key: crypto.randomUUID(), itemId, qty: '1' })
const payModes = [['cash', '💵', 'Cash'], ['upi', '📱', 'UPI'], ['credit', '📒', 'Credit']] as const

export default function NewBill() {
  const navigate = useNavigate()
  const isOwner = localStorage.getItem('role') === 'owner'
  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? []
  const brands     = useLiveQuery(() => db.brands.toArray(), []) ?? []
  const varieties  = useLiveQuery(() => db.varieties.toArray(), []) ?? []
  const items      = useLiveQuery(() => db.items.toArray(), []) ?? []
  const customers  = useLiveQuery(() => db.customers.toArray(), []) ?? []
  const unsynced   = useLiveQuery(() => db.bills.where('not_synced').equals(1).toArray(), []) ?? []
  const creditData = useLiveQuery(async () => {
    const [bills, repayments] = await Promise.all([
      db.bills.where('payment_mode').equals('credit').toArray(),
      db.repayments.toArray(),
    ])
    return { bills, repayments }
  }, [])

  const [rows, setRows] = useState<Row[]>([newRow()])
  const [search, setSearch] = useState('')
  const [discount, setDiscount] = useState('')
  const [mode, setMode] = useState<Bill['payment_mode']>('cash')
  const [choice, setChoice] = useState('')
  const [custSearch, setCustSearch] = useState('')
  const [custName, setCustName] = useState('')
  const [phone, setPhone] = useState('')
  const [custAddress, setCustAddress] = useState('')
  const [smsReminderConsent, setSmsReminderConsent] = useState(false)
  const [custFile, setCustFile] = useState<File | undefined>()
  const [saving, setSaving] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const custSearchRef = useRef<HTMLInputElement>(null)
  const addRowRef = useRef<HTMLButtonElement>(null)
  const focusRow = useRef('')

  const getDisplayName = (item: Item) => itemDisplayName(item, categories, brands, varieties)
  const find = (id: string): Item | undefined => items.find(i => i.id === id)
  const lineTotal = (r: Row) => parseFloat(((find(r.itemId)?.price ?? 0) * (Number(r.qty) || 0)).toFixed(2))

  const query = search.trim().toLowerCase()
  const quickPicks = items.filter(i =>
    query ? getDisplayName(i).toLowerCase().includes(query) : i.favourite
  )

  const custQuery = custSearch.trim().toLowerCase()
  const sortedCustomers = [...customers].sort((a, b) => a.name.localeCompare(b.name))
  const matches = sortedCustomers.filter(c =>
    c.name.toLowerCase().includes(custQuery) || (c.phone ?? '').includes(custQuery))
  const selected = customers.find(c => c.id === choice)

  const isNewCustomer = mode === 'credit' && choice === 'new'
  const phoneAlreadyExists = isNewCustomer && phone.length === 10 && customers.some(c => c.phone === phone)
  const custNameError = isNewCustomer && !custName.trim() ? 'Enter a customer name.' : ''
  const phoneError = !isNewCustomer ? ''
    : phone.length !== 10 ? 'Enter a 10-digit phone number.'
    : phoneAlreadyExists ? 'This phone number already exists. Search for that customer instead.'
    : ''

  const filled = rows.filter(r => r.itemId !== '')
  const subtotal = parseFloat(filled.reduce((sum, r) => sum + lineTotal(r), 0).toFixed(2))
  const discountAmt = parseFloat(Math.min(subtotal, Math.max(0, Number(discount) || 0)).toFixed(2))
  const total = parseFloat((subtotal - discountAmt).toFixed(2))

  const currentCredit = choice && choice !== 'new' && creditData
    ? creditData.bills.filter(b => b.customer_id === choice).reduce((s, b) => s + b.total, 0)
      - creditData.repayments.filter(r => r.customer_id === choice).reduce((s, r) => s + r.amount, 0)
    : 0
  const creditLimit = getCachedShopCreditLimit()
  const projectedCredit = Number((currentCredit + total).toFixed(2))
  const creditLimitCheckLoading = mode === 'credit' && creditLimit !== null
    && !!choice && choice !== 'new' && !creditData
  const canCheckCreditLimit = choice === 'new' || (!!selected && !!creditData)
  const creditLimitExceeded = mode === 'credit' && creditLimit !== null
    && canCheckCreditLimit && projectedCredit > creditLimit

  const stockLeft = (item: Item) => Math.max(0, Number(item.available_qty ?? 0) - unsynced
    .flatMap(b => b.lines).filter(l => l.item_id === item.id).reduce((s, l) => s + l.quantity, 0))
  const inBill = (id: string) => filled.filter(r => r.itemId === id).reduce((s, r) => s + (Number(r.qty) || 0), 0)
  const overStock = filled.map(r => find(r.itemId)).find(i => i && inBill(i.id) > stockLeft(i) + 0.000001)

  const customerOk = mode !== 'credit' || (choice === 'new' ? !custNameError && !phoneError : choice !== '')
  const valid = filled.length > 0 && filled.every(r => find(r.itemId) && Number(r.qty) > 0)
    && customerOk && !overStock && !creditLimitCheckLoading && !creditLimitExceeded

  const update = (key: string, change: Partial<Row>) =>
    setRows(rs => rs.map(r => r.key === key ? { ...r, ...change } : r))

  const addItem = (itemId: string) => {
    setRows(rs => {
      const same = rs.find(r => r.itemId === itemId)
      if (same) return rs.map(r => r === same ? { ...r, qty: String(Number(r.qty) + 1) } : r)
      return [...rs.filter(r => r.itemId !== ''), newRow(itemId)]
    })
    setSearch('')
    if (query) searchRef.current?.focus()
  }

  const addRow = () => {
    const row = newRow(); focusRow.current = row.key
    setRows(rs => [...rs, row])
  }

  const removeRow = (key: string) => {
    setRows(rs => rs.filter(r => r.key !== key))
    addRowRef.current?.focus()
  }

  const chooseCustomer = (value: string) => {
    setChoice(value); setCustSearch('')
    custSearchRef.current?.focus()
  }

  async function save() {
    if (!valid) return
    setSaving(true)
    const id = crypto.randomUUID()
    const now = new Date().toISOString()
    try {
      await db.transaction('rw', db.customers, db.customerDocs, db.bills, async () => {
        let customerId: string | null = mode === 'credit' ? choice : null
        if (isNewCustomer) {
          customerId = crypto.randomUUID()
          await db.customers.add({
            id: customerId, name: custName.trim(),
            phone, address: custAddress.trim() || undefined,
            sms_reminder_consent: smsReminderConsent, not_synced: 1,
          })
          if (custFile) await db.customerDocs.put({ customer_id: customerId, file: custFile })
        }
        await db.bills.add({
          id,
          customer_id: customerId,
          lines: filled.map(r => {
            const item = find(r.itemId)!
            return {
              item_id: item.id,
              name: getDisplayName(item),   // snapshot computed name
              unit: item.selling_unit,       // snapshot selling unit
              price: item.price,
              quantity: Number(r.qty),
            }
          }),
          discount: discountAmt,
          total,
          payment_mode: mode,
          created_by: localStorage.getItem('userId') ?? '',
          created_at: now,
          is_edited: 0,                      // NEW: not edited yet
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

      {/* Favourites grid */}
      <div className="grid">
        {items.filter(i => i.favourite).map(i => (
          <button type="button" key={i.id} onClick={() => addItem(i.id)}>
            {getDisplayName(i)}
          </button>
        ))}
      </div>

      {/* Search */}
      <input ref={searchRef} type="search" aria-label="Search items" placeholder="Search items"
        value={search} onChange={e => setSearch(e.target.value)} />

      {!query && items.length === 0 && <p>No items yet. Add them on the Items screen.</p>}
      {query && quickPicks.length === 0 && <p>No matching items.</p>}
      {query && quickPicks.length > 0 && (
        <div className="grid">
          {quickPicks.map(i => (
            <button type="button" key={i.id} onClick={() => addItem(i.id)}>
              {getDisplayName(i)}
            </button>
          ))}
        </div>
      )}

      {/* Bill lines table */}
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
              const name = item ? getDisplayName(item) : ''
              return (
                <tr key={r.key}>
                  <td>{index + 1}</td>
                  <td>
                    <select value={r.itemId} aria-label={`Item, row ${index + 1}`}
                      ref={el => { if (el && focusRow.current === r.key) { el.focus(); focusRow.current = '' } }}
                      onChange={e => update(r.key, { itemId: e.target.value })}>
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
                  <td>{item ? rupees(item.price) : ''}</td>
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

      <button ref={addRowRef} type="button" onClick={addRow}>+ Add item</button>

      <p><label>Discount (₹) <input type="number" min="0" step="0.01" value={discount}
        onChange={e => setDiscount(e.target.value)} /></label></p>
      <p>Price before discount: {rupees(subtotal)}</p>
      <p>Discount: − {rupees(discountAmt)}</p>
      <p><strong>Final price: {rupees(total)}</strong></p>

      {/* Payment mode */}
      <fieldset className="pay">
        <legend>Payment mode</legend>
        {payModes.map(([value, icon, label]) => (
          <label key={value}>
            <input type="radio" name="mode" checked={mode === value} onChange={() => setMode(value)} />
            <span><span aria-hidden="true">{icon}</span>{label}</span>
          </label>
        ))}
      </fieldset>

      {/* Credit customer section */}
      {mode === 'credit' && (
        <>
          <p>
            <input ref={custSearchRef} type="search" aria-label="Search customer by name or phone"
              placeholder="Search name or phone no" value={custSearch}
              onChange={e => { setCustSearch(e.target.value); setChoice('') }} />
          </p>
          {custQuery && (
            <div className="results">
              {matches.map(c => (
                <button type="button" key={c.id} onClick={() => chooseCustomer(c.id)}>
                  {c.name} ({c.phone ?? 'No phone'})
                </button>
              ))}
              {matches.length === 0 && (
                <button type="button" onClick={() => chooseCustomer('new')}>+ Add new customer</button>
              )}
            </div>
          )}
          <p><label>Customer{' '}
            <select value={choice} onChange={e => setChoice(e.target.value)}>
              <option value="">Select customer</option>
              <option value="new">+ New customer</option>
              {sortedCustomers.map(c => (
                <option key={c.id} value={c.id}>{c.name} ({c.phone ?? 'No phone'})</option>
              ))}
            </select>
          </label></p>
          {selected && <p role="status">Selected: <strong>{selected.name}</strong> {selected.phone}</p>}
          {choice && choice !== 'new' && creditData && (
            <p style={{ color: 'var(--muted)', fontSize: '0.875rem' }}>
              Current balance: {rupees(currentCredit)}
            </p>
          )}
          {creditLimitCheckLoading && (
            <p role="status" style={{ color: 'var(--muted)', fontSize: '0.875rem' }}>
              Loading the customer's balance to check the credit limit…
            </p>
          )}
          {creditLimitExceeded && creditLimit !== null && (
            <p className="form-error" role="alert">
              Credit limit is {rupees(creditLimit)}. This bill would bring the customer's outstanding balance to {rupees(projectedCredit)}.
            </p>
          )}

          {choice === 'new' && (
            <>
              <p><label>Customer name{' '}
                <input value={custName} aria-invalid={!!custNameError} onChange={e => setCustName(e.target.value)} />
              </label>
              {custNameError && <span className="form-error" role="alert">{custNameError}</span>}</p>
              <p><label>Phone no{' '}
                <input type="tel" inputMode="numeric" value={phone} aria-invalid={!!phoneError}
                  onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} />
              </label>
              {phoneError && <span className="form-error" role="alert">{phoneError}</span>}</p>
              <p><label>Address{' '}
                <input type="text" placeholder="Address" value={custAddress}
                  onChange={e => setCustAddress(e.target.value)} />
              </label></p>
              {isOwner && (
                <label className="sms-reminder-option">
                  <span className="sms-reminder-option__copy">
                    <strong>Automatic SMS reminders</strong>
                    <small>Send after the shop's configured day limit if a balance remains.</small>
                  </span>
                  <span className="sms-toggle">
                    <input className="sms-toggle__input" type="checkbox" role="switch"
                      checked={smsReminderConsent} aria-label="Enable automatic SMS reminders for this customer"
                      onChange={e => setSmsReminderConsent(e.target.checked)} />
                    <span className="sms-toggle__track" aria-hidden="true"><span /></span>
                    <span className="sms-toggle__state">{smsReminderConsent ? 'On' : 'Off'}</span>
                  </span>
                </label>
              )}
              <p><label>ID proof (photo or PDF){' '}
                <input type="file" accept="image/*,application/pdf"
                  onChange={e => setCustFile(e.target.files?.[0])} />
              </label></p>
            </>
          )}
        </>
      )}

      {overStock && (
        <p className="form-error" role="alert">
          ⚠ Only {stockLeft(overStock)} {overStock.selling_unit} of {getDisplayName(overStock)} in stock.
        </p>
      )}

      <p role="status">
        {valid || overStock || creditLimitExceeded || creditLimitCheckLoading ? ''
          : filled.length === 0 ? 'Select an item.'
          : !customerOk ? 'For credit, choose a customer or complete the required customer details.'
          : 'Check the item quantities.'}
      </p>

      {mode === 'upi' && total > 0 && !overStock && <UpiQr key={total} paise={total * 100} />}

      <button type="button" className="primary" disabled={!valid || saving} onClick={save}>Save bill</button>
    </section>
  )
}
