import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Bill, billTotal } from '../db'

const toRupees = (p: number) => `₹${p.toFixed(2)}`
const toRaw = (p: number) => p.toFixed(2)
const localDay = (d: string | number | Date) => new Date(d).toLocaleDateString('en-CA') // YYYY-MM-DD
const showDay = (day: string) => new Date(`${day}T00:00:00`).toDateString()
const showTime = (d: string | number | Date) =>
  new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
const csvText = (s: string) => `"${s.replace(/"/g, '""')}"`

type PaidRow = { key: string; created_at: string; name: string; amount: number }

function exportCSV(bills: Bill[], paid: PaidRow[], from: string, to: string) {
  if (bills.length === 0 && paid.length === 0) return alert('Nothing to export for these dates.')

  const rows: string[] = [
    'Bill ID,Date,Time,Payment Mode,Item,Qty,Unit,Price (₹),Line Total (₹),Discount (₹),Bill Total (₹)'
  ]

  for (const bill of bills) {
    for (const [i, line] of bill.lines.entries()) {
      const first = i === 0
      rows.push([
        first ? bill.id : '',
        first ? localDay(bill.created_at) : '',
        first ? showTime(bill.created_at) : '',
        first ? bill.payment_mode : '',
        csvText(line.name),
        line.quantity,
        line.unit,
        toRaw(line.price),
        toRaw(parseFloat((line.price * line.quantity).toFixed(2))),
        first ? toRaw(bill.discount) : '',
        first ? toRaw(billTotal(bill)) : '',
      ].join(','))
    }
    rows.push('')
  }

  if (paid.length > 0) {
    rows.push('Credit Paid', 'Date,Time,Customer,Amount (₹)')
    for (const p of paid) {
      rows.push([localDay(p.created_at), showTime(p.created_at), csvText(p.name), toRaw(p.amount)].join(','))
    }
  }

  const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = from === to ? `quickbill-${from}.csv` : `quickbill-${from}-to-${to}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export default function Summary() {
  const today = localDay(new Date())

  // null means "today", so the page moves on by itself after midnight on the next render
  const [range, setRange] = useState<{ from: string; to: string } | null>(null)
  const from = range?.from ?? today
  const to = range?.to ?? today
  const isToday = from === today && to === today

  const changeFrom = (value: string) => {
    if (value) setRange({ from: value, to: value > to ? value : to })
  }
  const changeTo = (value: string) => {
    if (value) setRange({ from: value < from ? value : from, to: value })
  }

  const data = useLiveQuery(async () => {
    const inRange = (d: string | number | Date) => {
      const day = localDay(d)
      return day >= from && day <= to
    }
    const [bills, allCreditBills, allRepayments, customers] = await Promise.all([
      db.bills.filter(b => inRange(b.created_at)).toArray(),
      db.bills.where('payment_mode').equals('credit').toArray(),
      db.repayments.toArray(),
      db.customers.toArray(),
    ])
    bills.sort((a, b) => a.created_at.localeCompare(b.created_at))

    const names = new Map(customers.map(c => [c.id, c.name]))
    const paid: PaidRow[] = allRepayments
      .filter(p => inRange(p.created_at))
      .map(p => ({
        key: p.id,
        created_at: p.created_at,
        name: names.get(p.customer_id) ?? 'Unknown customer',
        amount: p.amount,
      }))
      .sort((a, b) => a.created_at.localeCompare(b.created_at))

    return { bills, paid, allCreditBills, allRepayments }
  }, [from, to])

  if (!data) return <p>Loading…</p>

  const { bills, paid, allCreditBills, allRepayments } = data

  // Totals for the selected dates
  const sum = (list: Bill[]) => list.reduce((s, b) => s + billTotal(b), 0)
  const total = sum(bills)
  const cash = sum(bills.filter(b => b.payment_mode === 'cash'))
  const upi = sum(bills.filter(b => b.payment_mode === 'upi'))
  const credit = sum(bills.filter(b => b.payment_mode === 'credit'))
  const paidTotal = paid.reduce((s, p) => s + p.amount, 0)

  const qtyMap = new Map<string, { id: string; name: string; unit: string; qty: number }>()
  for (const bill of bills) {
    for (const line of bill.lines) {
      const existing = qtyMap.get(line.item_id)
      if (existing) existing.qty += line.quantity
      else qtyMap.set(line.item_id, { id: line.item_id, name: line.name, unit: line.unit, qty: line.quantity })
    }
  }
  const top5 = Array.from(qtyMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 5)

  // Outstanding credit (all time)
  const balanceMap = new Map<string, number>()
  for (const bill of allCreditBills) {
    if (!bill.customer_id) continue
    balanceMap.set(bill.customer_id, (balanceMap.get(bill.customer_id) ?? 0) + billTotal(bill))
  }
  for (const r of allRepayments) {
    balanceMap.set(r.customer_id, (balanceMap.get(r.customer_id) ?? 0) - r.amount)
  }
  const debtors = Array.from(balanceMap.values()).filter(bal => bal > 0)
  const totalOutstanding = debtors.reduce((s, bal) => s + bal, 0)
  const debtorCount = debtors.length

  return (
    <div className="summary-page">
      <div className="summary-header">
        <div>
          <h2 style={{ margin: 0 }}>{isToday ? 'Daily Summary' : 'Sales Summary'}</h2>
          <p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: '0.875rem' }}>
            {from === to ? showDay(from) : `${showDay(from)} to ${showDay(to)}`}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {bills.length === 0 && (
            <span className="summary-pill summary-pill--grey">No sales</span>
          )}
          <button type="button" style={{ width: 'auto', padding: '8px 16px' }}
            onClick={() => exportCSV(bills, paid, from, to)} aria-label="Export selected dates as CSV">
            ⬇ Export CSV
          </button>
        </div>
      </div>

      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
        <label>
          From date
          <input type="date" value={from} max={today} onChange={e => changeFrom(e.target.value)} />
        </label>
        <label>
          To date
          <input type="date" value={to} max={today} onChange={e => changeTo(e.target.value)} />
        </label>
        <button type="button" style={{ width: 'auto', padding: '8px 16px' }}
          disabled={isToday} onClick={() => setRange(null)}>
          Today
        </button>
      </div>

      <div className="summary-stats">
        <div className="stat-card stat-card--green">
          <span className="stat-label">Total Sales</span>
          <span className="stat-value">{toRupees(total)}</span>
          <span className="stat-sub">{bills.length} bill{bills.length !== 1 ? 's' : ''}</span>
        </div>
        <div className="stat-card stat-card--green">
          <span className="stat-label">Credit Paid</span>
          <span className="stat-value">{toRupees(paidTotal)}</span>
          <span className="stat-sub">{paid.length} payment{paid.length !== 1 ? 's' : ''}</span>
        </div>
        <div className="stat-card stat-card--blue">
          <span className="stat-label">Unique Items Sold</span>
          <span className="stat-value">{qtyMap.size}</span>
          <span className="stat-sub">distinct products</span>
        </div>
        <div className="stat-card stat-card--red">
          <span className="stat-label">Credit to Collect</span>
          <span className="stat-value">{toRupees(totalOutstanding)}</span>
          <span className="stat-sub">{debtorCount} customer{debtorCount !== 1 ? 's' : ''} pending (all time)</span>
        </div>
      </div>

      <div className="summary-cols">
        <div className="card">
          <h3 className="summary-section-title">Payment Split</h3>
          <div className="split-row split-row--cash"><span>💵 Cash</span><strong>{toRupees(cash)}</strong></div>
          <div className="split-row split-row--upi"><span>📱 UPI</span><strong>{toRupees(upi)}</strong></div>
          <div className="split-row split-row--credit"><span>📒 Credit given</span><strong>{toRupees(credit)}</strong></div>
        </div>
        <div className="card">
          <h3 className="summary-section-title">Top Items</h3>
          {top5.length === 0
            ? <p style={{ color: 'var(--muted)', margin: 0 }}>No items sold in these dates.</p>
            : top5.map((item, i) => (
              <div className="top-item-row" key={item.id}>
                <span className="top-item-rank">{i + 1}</span>
                <span className="top-item-name">{item.name}</span>
                <span className="top-item-qty">{Number(item.qty.toFixed(3))} {item.unit}</span>
              </div>
            ))}
        </div>
      </div>

      <div className="card">
        <h3 className="summary-section-title">Outstanding Credit</h3>
        <p style={{ color: 'var(--muted)', fontSize: '0.8rem', margin: '0 0 12px' }}>Across all time, not just today</p>
        {debtorCount === 0
          ? <p style={{ color: '#16a34a', fontWeight: 600, margin: 0 }}>✅ All credits settled</p>
          : (
            <div style={{ display: 'flex', gap: 24 }}>
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Total to collect</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#c0392b' }}>{toRupees(totalOutstanding)}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Customers owing</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#c0392b' }}>{debtorCount}</div>
              </div>
            </div>
          )}
      </div>

      <div className="card">
        <h3 className="summary-section-title">Credit Paid</h3>
        {paid.length === 0
          ? <p style={{ color: 'var(--muted)', margin: 0 }}>No credit payments in these dates.</p>
          : paid.map(p => (
            <div className="split-row" key={p.key}>
              <span>
                {p.name}
                <small style={{ display: 'block', color: 'var(--muted)' }}>
                  {showDay(localDay(p.created_at))}, {showTime(p.created_at)}
                </small>
              </span>
              <strong>{toRupees(p.amount)}</strong>
            </div>
          ))}
      </div>
    </div>
  )
}
