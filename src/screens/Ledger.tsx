import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '../db'
import { shopId } from '../data'
import { whatsappReminderUrl } from '../whatsapp'
import UpiQr from '../components/UpiQr'

const rupees = (p: number) => `₹${(p / 100).toFixed(2)}`

const th = { textAlign: 'left', padding: 8, borderBottom: '2px solid #ccc' } as const
const td = { textAlign: 'left', padding: 8, borderBottom: '1px solid #eee' } as const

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
  const [paymentError, setPaymentError] = useState('')

  if (!data) return <p>Loading…</p>
  const { customers, bills, payments } = data

  const balance = (id: string) =>
    bills.filter(b => b.customer_id === id).reduce((s, b) => s + b.total_paise, 0) -
    payments.filter(p => p.customer_id === id).reduce((s, p) => s + p.amount_paise, 0)

  const customer = customers.find(c => c.id === selected)
  const paymentAmountPaise = Math.round(Number(amount) * 100)
  const currentBalance = customer ? balance(customer.id) : 0
  const history = [
    ...bills.filter(b => b.customer_id === selected)
      .map(b => ({ id: b.id, at: b.created_at, paise: b.total_paise, billId: b.id, label: 'Credit bill' })),
    ...payments.filter(p => p.customer_id === selected)
      .map(p => ({ id: p.id, at: p.created_at, paise: p.amount_paise, billId: '', label: `Paid by ${p.mode === 'upi' ? 'UPI' : 'cash'}` })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  async function pay(e: { preventDefault(): void }) {
    e.preventDefault()
    const amount_paise = Math.round(Number(amount) * 100)
    if (amount_paise <= 0 || amount_paise > balance(selected)) {
      setPaymentError('Enter an amount up to the balance.')
      return
    }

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

          {balance(customer.id) > 0 && customer.phone && (
            <a
              href={whatsappReminderUrl(customer.phone, customer.name, balance(customer.id))}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Send WhatsApp payment reminder to ${customer.name}`}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                background: '#25D366', color: '#fff', borderRadius: 8,
                padding: '8px 16px', textDecoration: 'none', fontWeight: 600,
                fontSize: '0.9rem', marginBottom: 12,
              }}
            >
              <span aria-hidden="true">💬</span> Send WhatsApp reminder
            </a>
          )}

          {balance(customer.id) > 0 && (
            <>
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
              {mode === 'upi' && paymentAmountPaise > 0 && paymentAmountPaise <= currentBalance
                && <UpiQr paise={paymentAmountPaise} />}
            </>
          )}

          <h3>History</h3>
          {history.length === 0 ? (
            <p>No history yet.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={th}>Date</th>
                    <th style={th}>Details</th>
                    <th style={{ ...th, textAlign: 'right' }}>Amount</th>
                    <th style={th}>Bill</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map(h => (
                    <tr key={h.id}>
                      <td style={td}>{new Date(h.at).toLocaleString('en-IN')}</td>
                      <td style={td}>{h.label}</td>
                      <td style={{ ...td, textAlign: 'right' }}>{rupees(h.paise)}</td>
                      <td style={td}>
                        {h.billId ? <Link to={`/bill/${h.billId}`}>View bill</Link> : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {paymentError && (
        <div className="modal-backdrop" role="alertdialog" aria-modal="true"
          aria-labelledby="payment-error-title" aria-describedby="payment-error-message">
          <div className="modal-box">
            <h3 id="payment-error-title">Invalid payment amount</h3>
            <p id="payment-error-message">{paymentError}</p>
            <button type="button" className="primary" autoFocus
              onClick={() => setPaymentError('')}>OK</button>
          </div>
        </div>
      )}
    </section>
  )
}
