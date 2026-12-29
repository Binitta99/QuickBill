import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { BrowserMultiFormatReader } from '@zxing/browser'
import { db, billTotal } from '../db'
import { whatsappReminderUrl } from '../whatsapp'
import UpiQr from '../components/UpiQr'

const rupees = (p: number) => `₹${(p / 100).toFixed(2)}`
const th = { textAlign: 'left', padding: 8, borderBottom: '2px solid #ccc' } as const
const td = { textAlign: 'left', padding: 8, borderBottom: '1px solid #eee' } as const

type Tab = 'credits' | 'bills'

export default function Ledger() {
  const [searchParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>(searchParams.get('customer') ? 'credits' : 'credits')

  return (
    <section>
      <h2 style={{ marginBottom: 16 }}>Ledger</h2>

      {/* ── Tab switcher ── */}
      <div style={{ display: 'flex', gap: 0, marginBottom: 20, borderBottom: '2px solid var(--line)' }}>
        {(['credits', 'bills'] as Tab[]).map(t => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            style={{
              padding: '10px 24px',
              background: 'none',
              border: 'none',
              borderBottom: tab === t ? '2px solid var(--green)' : '2px solid transparent',
              marginBottom: -2,
              fontWeight: tab === t ? 700 : 400,
              color: tab === t ? 'var(--green)' : 'var(--muted)',
              cursor: 'pointer',
              fontSize: '1rem',
              textTransform: 'capitalize',
            }}
          >
            {t === 'credits' ? '💳 Credits' : '🧾 Bills'}
          </button>
        ))}
      </div>

      {tab === 'credits' ? <CreditsTab /> : <BillsTab />}    </section>
  )
}

// ── Credits tab ───────────────────────────────────────────────────────────────

function CreditsTab() {
  const [searchParams] = useSearchParams()
  const data = useLiveQuery(async () => ({
    customers: await db.customers.toArray(),
    bills: await db.bills.where('payment_mode').equals('credit').toArray(),
    payments: await db.payments.toArray(),
  }), [])
  const [selected, setSelected] = useState(searchParams.get('customer') ?? '')
  const [amount, setAmount] = useState('')
  const [mode, setMode] = useState<'cash' | 'upi'>('cash')
  const [saving, setSaving] = useState(false)
  const [paymentError, setPaymentError] = useState('')

  if (!data) return <p>Loading…</p>
  const { customers, bills, payments } = data

  const balance = (id: string) =>
    bills.filter(b => b.customer_id === id).reduce((s, b) => s + billTotal(b), 0) -
    payments.filter(p => p.customer_id === id).reduce((s, p) => s + p.amount_paise, 0)

  const customer = customers.find(c => c.id === selected)
  const paymentAmountPaise = Math.round(Number(amount) * 100)
  const currentBalance = customer ? balance(customer.id) : 0

  const history = [
    ...bills.filter(b => b.customer_id === selected)
      .map(b => ({ id: b.id, at: b.created_at, paise: billTotal(b), billId: b.id, label: 'Credit bill' })),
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
    <>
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
              target="_blank" rel="noopener noreferrer"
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
          {history.length === 0 ? <p>No history yet.</p> : (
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
                        {h.billId ? <Link to={`/bill/${h.billId}`}>View bill</Link> : '—'}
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
        <div className="modal-backdrop" role="alertdialog" aria-modal="true">
          <div className="modal-box">
            <h3>Invalid payment amount</h3>
            <p>{paymentError}</p>
            <button type="button" className="primary" autoFocus
              onClick={() => setPaymentError('')}>OK</button>
          </div>
        </div>
      )}
    </>
  )
}

// ── Bills tab ─────────────────────────────────────────────────────────────────

function BillsTab() {
  const navigate = useNavigate()
  const data = useLiveQuery(async () => ({
    bills: await db.bills.orderBy('created_at').reverse().toArray(),
    customers: await db.customers.toArray(),
  }), [])

  const [search, setSearch] = useState('')
  const [filterMode, setFilterMode] = useState<'all' | 'cash' | 'upi' | 'credit'>('all')
  const [scanning, setScanning] = useState(false)
  const [scanError, setScanError] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const readerRef = useRef<BrowserMultiFormatReader | null>(null)

  // ── Barcode scanner ──────────────────────────────────────────────────────
  async function startScan() {
    setScanError('')
    setScanning(true)
  }

  function stopScan() {
    // Stop all camera tracks to turn off the camera light
    if (videoRef.current?.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream
      stream.getTracks().forEach(track => track.stop())
      videoRef.current.srcObject = null
    }
    setScanning(false)
  }

  useEffect(() => {
    if (!scanning || !videoRef.current) return

    const reader = new BrowserMultiFormatReader()
    readerRef.current = reader
    let cancelled = false

    reader.decodeOnceFromVideoDevice(undefined, videoRef.current)
      .then(result => {
        if (cancelled) return
        // Stop camera before navigating
        if (videoRef.current?.srcObject) {
          const stream = videoRef.current.srcObject as MediaStream
          stream.getTracks().forEach(track => track.stop())
          videoRef.current.srcObject = null
        }
        setScanning(false)
        navigate(`/bill/${result.getText().trim()}`)
      })
      .catch((e: Error) => {
        if (cancelled) return
        if (e.message?.includes('Permission') || e.message?.includes('camera')) {
          setScanError('Camera permission denied. Please allow camera access.')
        } else if (!e.message?.includes('stopped')) {
          setScanError(e.message)
        }
        setScanning(false)
      })

    return () => {
      cancelled = true
      // Stop camera on unmount (e.g. tab switch)
      if (videoRef.current?.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream
        stream.getTracks().forEach(track => track.stop())
      }
    }
  }, [scanning])

  if (!data) return <p>Loading…</p>
  const { bills, customers } = data

  const customerName = (id: string | null) =>
    id ? (customers.find(c => c.id === id)?.name ?? 'Unknown') : 'Walk-in'

  const query = search.trim().toLowerCase()
  const filtered = bills
    .filter(b => filterMode === 'all' || b.payment_mode === filterMode)
    .filter(b => {
      if (!query) return true
      const name = customerName(b.customer_id).toLowerCase()
      const date = new Date(b.created_at).toLocaleDateString('en-IN')
      return name.includes(query) || date.includes(query) || b.id.includes(query)
    })

  return (
    <>
      {/* Controls row */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          type="search"
          placeholder="Search by customer, date or bill ID…"
          aria-label="Search bills"
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ flex: 1, minWidth: 200 }}
        />
        <select
          aria-label="Filter by payment mode"
          value={filterMode}
          onChange={e => setFilterMode(e.target.value as typeof filterMode)}
          style={{ width: 'auto' }}
        >
          <option value="all">All modes</option>
          <option value="cash">Cash</option>
          <option value="upi">UPI</option>
          <option value="credit">Credit</option>
        </select>
        <button
          type="button"
          onClick={startScan}
          aria-label="Scan barcode"
          style={{ width: 'auto', padding: '8px 16px' }}
        >
          📷 Scan
        </button>
      </div>

      {/* Scanner */}
      {scanning && (
        <div className="card" style={{ marginBottom: 16, textAlign: 'center' }}>
          <p style={{ margin: '0 0 8px', fontWeight: 600 }}>Point camera at the bill barcode</p>
          <video
            ref={videoRef}
            style={{ width: '100%', maxWidth: 400, borderRadius: 8, background: '#000' }}
            autoPlay
            playsInline
            muted
          />
          <div style={{ marginTop: 8 }}>
            <button type="button" onClick={stopScan} style={{ width: 'auto', padding: '6px 16px' }}>
              ✕ Cancel
            </button>
          </div>
          {scanError && <p style={{ color: '#c0392b', marginTop: 8 }}>{scanError}</p>}
        </div>
      )}

      {/* Bills list */}
      {filtered.length === 0 ? (
        <p style={{ color: 'var(--muted)' }}>No bills found.</p>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="items-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Customer</th>
                <th>Mode</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {filtered.map(b => (
                <tr key={b.id}>
                  <td style={{ fontSize: '0.875rem' }}>
                    {new Date(b.created_at).toLocaleDateString('en-IN')}{' '}
                    <span style={{ color: 'var(--muted)' }}>
                      {new Date(b.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </td>
                  <td>{customerName(b.customer_id)}</td>
                  <td>
                    <span style={{
                      background: b.payment_mode === 'cash' ? '#dcfce7'
                        : b.payment_mode === 'upi' ? '#dbeafe' : '#fef9c3',
                      color: b.payment_mode === 'cash' ? '#166534'
                        : b.payment_mode === 'upi' ? '#1e40af' : '#854d0e',
                      borderRadius: 20, padding: '2px 8px', fontSize: '0.75rem', fontWeight: 600,
                    }}>
                      {b.payment_mode.toUpperCase()}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>{rupees(billTotal(b))}</td>
                  <td>
                    <Link to={`/bill/${b.id}`}
                      style={{ fontSize: '0.875rem', color: 'var(--green)', fontWeight: 600 }}>
                      View →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
