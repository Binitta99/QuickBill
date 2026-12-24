import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Bill } from '../db'
import { shopId } from '../data'

const toRupees = (paise: number) => `₹${(paise / 100).toFixed(2)}`
const toRaw = (paise: number) => (paise / 100).toFixed(2)
const localDay = (d: string | Date) => new Date(d).toLocaleDateString('en-CA') // YYYY-MM-DD

function exportCSV(bills: Bill[], date: string) {
  if (bills.length === 0) return alert('No bills today to export.')

  const rows: string[] = [
    'Bill ID,Time,Payment Mode,Item,Qty,Unit,Price (₹),Line Total (₹),Discount (₹),Bill Total (₹)'
  ]

  for (const bill of bills) {
    const time = new Date(bill.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    for (const [i, line] of bill.lines.entries()) {
      const first = i === 0
      rows.push([
        first ? bill.id : '',
        first ? time : '',
        first ? bill.payment_mode : '',
        `"${line.name.replace(/"/g, '""')}"`,
        line.quantity,
        line.unit,
        toRaw(line.price_paise),
        toRaw(Math.round(line.price_paise * line.quantity)),
        first ? toRaw(bill.discount_paise) : '',
        first ? toRaw(bill.total_paise) : '',
      ].join(','))
    }
    rows.push('')
  }

  const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `quickbill-${date}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export default function Summary() {
  const today = localDay(new Date())

  const data = useLiveQuery(async () => {
    const [todayBills, allCreditBills, allPayments] = await Promise.all([
      db.bills.filter(b => b.shop_id === shopId() && localDay(b.created_at) === today).toArray(),
      db.bills.filter(b => b.shop_id === shopId() && b.payment_mode === 'credit').toArray(),
      db.payments.filter(p => p.shop_id === shopId()).toArray(),
    ])
    todayBills.sort((a, b) => a.created_at.localeCompare(b.created_at))
    return { todayBills, allCreditBills, allPayments }
  }, [today])

  if (!data) return <p>Loading…</p>

  const { todayBills, allCreditBills, allPayments } = data

  // Today's totals
  const sum = (bills: Bill[]) => bills.reduce((s, b) => s + b.total_paise, 0)
  const totalPaise = sum(todayBills)
  const cashPaise = sum(todayBills.filter(b => b.payment_mode === 'cash'))
  const upiPaise = sum(todayBills.filter(b => b.payment_mode === 'upi'))
  const creditPaise = sum(todayBills.filter(b => b.payment_mode === 'credit'))

  // Top 5 items
  const qtyMap = new Map<string, { id: string; name: string; unit: string; qty: number }>()
  for (const bill of todayBills) {
    for (const line of bill.lines) {
      const existing = qtyMap.get(line.item_id)
      if (existing) existing.qty += line.quantity
      else qtyMap.set(line.item_id, { id: line.item_id, name: line.name, unit: line.unit, qty: line.quantity })
    }
  }
  const top5 = Array.from(qtyMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 5)
  const uniqueItemCount = qtyMap.size

  // Outstanding credit
  const balanceMap = new Map<string, number>()
  for (const bill of allCreditBills) {
    if (!bill.customer_id) continue
    balanceMap.set(bill.customer_id, (balanceMap.get(bill.customer_id) ?? 0) + bill.total_paise)
  }
  for (const payment of allPayments) {
    balanceMap.set(payment.customer_id, (balanceMap.get(payment.customer_id) ?? 0) - payment.amount_paise)
  }
  const debtors = Array.from(balanceMap.values()).filter(bal => bal > 0)
  const totalOutstandingPaise = debtors.reduce((s, bal) => s + bal, 0)
  const debtorCount = debtors.length

  return (
    <div className="summary-page">
      <div className="summary-header">
        <div>
          <h2 style={{ margin: 0 }}>Daily Summary</h2>
          <p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: '0.875rem' }}>
            {new Date().toDateString()}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {todayBills.length === 0 && (
            <span className="summary-pill summary-pill--grey">No sales today</span>
          )}
          <button type="button" style={{ width: 'auto', padding: '8px 16px' }}
            onClick={() => exportCSV(todayBills, today)} aria-label="Export today's bills as CSV">
            ⬇ Export CSV
          </button>
        </div>
      </div>

      <div className="summary-stats">
        <div className="stat-card stat-card--green">
          <span className="stat-label">Total Sales</span>
          <span className="stat-value">{toRupees(totalPaise)}</span>
          <span className="stat-sub">{todayBills.length} bill{todayBills.length !== 1 ? 's' : ''}</span>
        </div>
        <div className="stat-card stat-card--blue">
          <span className="stat-label">Unique Items Sold</span>
          <span className="stat-value">{uniqueItemCount}</span>
          <span className="stat-sub">distinct products</span>
        </div>
        <div className="stat-card stat-card--red">
          <span className="stat-label">Credit to Collect</span>
          <span className="stat-value">{toRupees(totalOutstandingPaise)}</span>
          <span className="stat-sub">{debtorCount} customer{debtorCount !== 1 ? 's' : ''} pending</span>
        </div>
      </div>

      <div className="summary-cols">
        <div className="card">
          <h3 className="summary-section-title">Payment Split</h3>
          <div className="split-row split-row--cash">
            <span>💵 Cash</span><strong>{toRupees(cashPaise)}</strong>
          </div>
          <div className="split-row split-row--upi">
            <span>📱 UPI</span><strong>{toRupees(upiPaise)}</strong>
          </div>
          <div className="split-row split-row--credit">
            <span>📒 Credit given</span><strong>{toRupees(creditPaise)}</strong>
          </div>
        </div>

        <div className="card">
          <h3 className="summary-section-title">Top Items Today</h3>
          {top5.length === 0
            ? <p style={{ color: 'var(--muted)', margin: 0 }}>No items sold yet.</p>
            : top5.map((item, i) => (
              <div className="top-item-row" key={item.id}>
                <span className="top-item-rank">{i + 1}</span>
                <span className="top-item-name">{item.name}</span>
                <span className="top-item-qty">{item.qty} {item.unit}</span>
              </div>
            ))}
        </div>
      </div>

      <div className="card">
        <h3 className="summary-section-title">Outstanding Credit</h3>
        <p style={{ color: 'var(--muted)', fontSize: '0.8rem', margin: '0 0 12px' }}>
          Across all time, not just today
        </p>
        {debtorCount === 0
          ? <p style={{ color: '#16a34a', fontWeight: 600, margin: 0 }}>✅ All credits settled</p>
          : (
            <div style={{ display: 'flex', gap: 24 }}>
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Total to collect</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#c0392b' }}>
                  {toRupees(totalOutstandingPaise)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Customers owing</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#c0392b' }}>
                  {debtorCount}
                </div>
              </div>
            </div>
          )}
      </div>
    </div>
  )
}