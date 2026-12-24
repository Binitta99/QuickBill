import { useLiveQuery } from 'dexie-react-hooks'
import { useParams, Link } from 'react-router-dom'
import { db } from '../db'
import UpiQr from '../components/UpiQr'

const rupees = (p: number) => `₹${(p / 100).toFixed(2)}`

export default function BillView() {
  const { id = '' } = useParams()
  const data = useLiveQuery(async () => {
    const bill = await db.bills.get(id)
    const customer = bill?.customer_id ? await db.customers.get(bill.customer_id) : undefined
    return { bill, customer }
  }, [id])

  if (!data) return <p>Loading…</p>
  const { bill, customer } = data
  if (!bill) return <p>Bill not found. <Link to="/bill/new">New bill</Link></p>

  const shop = localStorage.getItem('shopName') || 'QuickBill'
  const date = new Date(bill.created_at).toLocaleString('en-IN')
  const mode = bill.payment_mode === 'upi' ? 'UPI' : bill.payment_mode === 'cash' ? 'Cash' : 'Credit'

  async function share() {
    const text = [
      shop, date,
      ...(customer ? [`Customer: ${customer.name}`] : []),
      ...bill!.lines.map(l =>
        `${l.name} ${l.quantity} ${l.unit} = ${rupees(Math.round(l.price_paise * l.quantity))}`),
      `Discount: ${rupees(bill!.discount_paise)}`,
      `Total: ${rupees(bill!.total_paise)} (${mode})`,
    ].join('\n')

    try {
      if (navigator.share) await navigator.share({ title: `${shop} bill`, text })
      else {
        await navigator.clipboard.writeText(text)
        alert('Bill copied. Paste it into any app.')
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') window.prompt('Copy the bill:', text)
    }
  }

  return (
    <section>
      <h2>{shop}</h2>
      <p>{date}</p>
      {customer && <p>Customer: {customer.name} {customer.phone}</p>}

      <div className="sheet">
        <table>
          <thead>
            <tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr>
          </thead>
          <tbody>
            {bill.lines.map((l, i) => (
              <tr key={i}>
                <td>{l.name}</td>
                <td>{l.quantity} {l.unit}</td>
                <td>{rupees(l.price_paise)}</td>
                <td>{rupees(Math.round(l.price_paise * l.quantity))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p>Discount: {rupees(bill.discount_paise)}</p>
      <p><strong>Grand total: {rupees(bill.total_paise)}</strong></p>
      <p>Payment: {mode}</p>
      {bill.payment_mode === 'upi' && <UpiQr paise={bill.total_paise} />}

      <p className="no-print">
        <button type="button" onClick={() => window.print()}>Print / Save PDF</button>{' '}
        <button type="button" onClick={share}>Share</button>{' '}
        <Link to="/bill/new">New bill</Link>
      </p>
    </section>
  )
}