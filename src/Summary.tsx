import { useLiveQuery } from 'dexie-react-hooks'
import { db, billTotal } from './db'

export default function Summary() {
  const today = new Date().toISOString().slice(0, 10) // e.g. "2024-12-20"

  const bills = useLiveQuery(
    () => db.bills.filter(b => b.created_at.startsWith(today)).toArray(),
    [today]
  ) ?? []

  if (bills.length === 0) {
    return (
      <div className="card">
        <h2>Daily Summary</h2>
        <p className="muted">No sales today.</p>
      </div>
    )
  }

  // ── Totals ──────────────────────────────────────────────────────────────────
  const totalPaise = bills.reduce((sum, b) => sum + billTotal(b), 0)
  const cashPaise  = bills.filter(b => b.payment_mode === 'cash').reduce((sum, b) => sum + billTotal(b), 0)
  const upiPaise   = bills.filter(b => b.payment_mode === 'upi').reduce((sum, b) => sum + billTotal(b), 0)
  const creditPaise = bills.filter(b => b.payment_mode === 'credit').reduce((sum, b) => sum + billTotal(b), 0)

  // ── Top 5 items ─────────────────────────────────────────────────────────────
  // Flatten all bill lines into one array, group by item_id, sum quantities
  const qtyMap = new Map<string, { name: string; unit: string; qty: number }>()

  for (const bill of bills) {
    for (const line of bill.lines) {
      const existing = qtyMap.get(line.item_id)
      if (existing) {
        existing.qty += line.quantity
      } else {
        qtyMap.set(line.item_id, { name: line.name, unit: line.unit, qty: line.quantity })
      }
    }
  }

  const top5 = Array.from(qtyMap.values())
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5)

  // ── Helpers ─────────────────────────────────────────────────────────────────
  const toRupees = (paise: number) => `₹${(paise / 100).toFixed(2)}`

  return (
    <div>
      <div className="card">
        <h2>Daily Summary</h2>
        <p className="muted">{new Date().toDateString()}</p>

        <div className="summary-total">
          <span>Total Sales</span>
          <strong>{toRupees(totalPaise)}</strong>
        </div>

        <div className="summary-split">
          <div className="summary-row">
            <span>💵 Cash</span>
            <span>{toRupees(cashPaise)}</span>
          </div>
          <div className="summary-row">
            <span>📱 UPI</span>
            <span>{toRupees(upiPaise)}</span>
          </div>
          <div className="summary-row">
            <span>📒 Credit</span>
            <span>{toRupees(creditPaise)}</span>
          </div>
        </div>
      </div>

      {top5.length > 0 && (
        <div className="card">
          <h2>Top Items Today</h2>
          {top5.map((item, i) => (
            <div className="summary-row" key={item.name}>
              <span>{i + 1}. {item.name}</span>
              <span>{item.qty} {item.unit}</span>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <p className="muted">{bills.length} bill{bills.length > 1 ? 's' : ''} today</p>
      </div>
    </div>
  )
}
