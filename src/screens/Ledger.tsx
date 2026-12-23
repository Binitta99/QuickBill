import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '../db'
import { shopId } from '../data'

const rupees = (p: number) => `₹${(p / 100).toFixed(2)}`

export default function Ledger() {
  const data = useLiveQuery(async () => ({
    customers: await db.customers.filter(c => c.shop_id === shopId()).toArray(),
    bills: await db.bills.filter(b => b.shop_id === shopId() && b.payment_mode === 'credit').toArray(),
    payments: await db.payments.filter(p => p.shop_id === shopId()).toArray(),
  }), [])
  const [selected, setSelected] = useState('')
  const [amount, setAmount] = useState('')
  const [mode, setMode] = useState<'cash' | 'upi'>('cash')
  const [saving, setSaving] = useState(false)

  if (!data) return <p>Loading…</p>
  const { customers, bills, payments } = data

  const balance = (id: string) =>
    bills.filter(b => b.customer_id === id).reduce((s, b) => s + b.total_paise, 0) -
    payments.filter(p => p.customer_id === id).reduce((s, p) => s + p.amount_paise, 0)

  const customer = customers.find(c => c.id === selected)
  const history = [
    ...bills.filter(b => b.customer_id === selected)
      .map(b => ({ id: b.id, at: b.created_at, paise: b.total_paise, billId: b.id, label: 'Credit bill' })),
    ...payments.filter(p => p.customer_id === selected)
      .map(p => ({ id: p.id, at: p.created_at, paise: p.amount_paise, billId: '', label: `Paid by ${p.mode === 'upi' ? 'UPI' : 'cash'}` })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  async function pay(e: { preventDefault(): void }) {
    e.preventDefault()
    const amount_paise = Math.round(Number(amount) * 100)
    if (amount_paise <= 0 || amount_paise > balance(selected))
      return alert('Enter an amount up to the balance.')

    setSaving(true)
    try {
      await db.payments.add({
        id: crypto.randomUUID(),
        shop_id: shopId(),
        customer_id: selected,
        amount_paise,
        mode,
        created_by: localStorage.getItem('userId') ?? '',
        created_at: new Date().toISOString(),
        not_synced: 1,
      })
      setAmount('')
    } catch (err) {
      alert((err as Error).message)
    }
    setSaving(false)
  }

  return (
    <section>
      <h2>Ledger</h2>
      <label>Customer{' '}
        <select value={selected} onChange={e => { setSelected(e.target.value); setAmount('') }}>
          <option value="">Select customer</option>
          {customers.map(c => (
            <option key={c.id} value={c.id}>{c.name}, due {rupees(balance(c.id))}</option>
          ))}
        </select>
      </label>
      {customers.length === 0 && <p>No customers yet. Make a credit bill first.</p>}

      {customer && (
        <>
          <p><strong>Balance: {rupees(balance(customer.id))}</strong> {customer.phone}</p>

          {balance(customer.id) > 0 && (
            <form onSubmit={pay}>
              <input type="number" min="0.01" step="0.01" inputMode="decimal" required
                aria-label="Payment amount in rupees" placeholder="Amount ₹"
                value={amount} onChange={e => setAmount(e.target.value)} />{' '}
              <select aria-label="Payment mode" value={mode}
                onChange={e => setMode(e.target.value as 'cash' | 'upi')}>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
              </select>{' '}
              <button disabled={saving}>Record payment</button>
            </form>
          )}

          <h3>History</h3>
          <ul>
            {history.map(h => (
              <li key={h.id}>
                {new Date(h.at).toLocaleString('en-IN')}: {h.label} {rupees(h.paise)}{' '}
                {h.billId && <Link to={`/bill/${h.billId}`}>View bill</Link>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}