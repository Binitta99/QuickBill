import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useParams, Link } from 'react-router-dom'
import { db } from '../db'
import { shopId, supabase } from '../data'
import UpiQr from '../components/UpiQr'

const rupees = (p: number) => `₹${(p / 100).toFixed(2)}`

export default function BillView() {
  const { id = '' } = useParams()
  const [shopPhone, setShopPhone] = useState(() => localStorage.getItem('shopPhone') || '')
  const data = useLiveQuery(async () => {
    const bill = await db.bills.get(id)
    const customer = bill?.customer_id ? await db.customers.get(bill.customer_id) : undefined
    return { bill, customer }
  }, [id])

  useEffect(() => {
    if (!navigator.onLine || !shopId()) return
    let active = true

    async function loadShopPhone() {
      try {
        const { data: shopData, error } = await supabase
          .from('shops')
          .select('phone')
          .eq('id', shopId())
          .single()
        if (error) {
          console.error('[bill] shop phone lookup failed:', error.message)
          return
        }
        const phone = shopData.phone ?? ''
        localStorage.setItem('shopPhone', phone)
        if (active) setShopPhone(phone)
      } catch (error) {
        console.error('[bill] shop phone lookup failed:', error)
      }
    }

    void loadShopPhone()

    return () => { active = false }
  }, [])

  if (!data) return <p>Loading…</p>
  const { bill, customer } = data
  if (!bill) return <p>Bill not found. <Link to="/bill/new">New bill</Link></p>

  const shop = localStorage.getItem('shopName') || 'QuickBill'
  const userName = localStorage.getItem('userName') || ''
  const role = localStorage.getItem('role')
  const date = new Date(bill.created_at)
  const dateLabel = date.toLocaleDateString('en-IN')
  const timeLabel = date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  const printedAt = new Date().toLocaleString('en-IN')
  const mode = bill.payment_mode === 'upi' ? 'UPI' : bill.payment_mode === 'cash' ? 'Cash' : 'Credit'

  function share() {
    const text = [
      shop, date.toLocaleString('en-IN'),
      ...(customer ? [`Customer: ${customer.name}`] : []),
      ...bill!.lines.map(l =>
        `${l.name} ${l.quantity} ${l.unit} = ${rupees(Math.round(l.price_paise * l.quantity))}`),
      `Discount: ${rupees(bill!.discount_paise)}`,
      `Total: ${rupees(bill!.total_paise)} (${mode})`,
    ].join('\n')

    const to = customer?.phone ? `91${customer.phone}` : ''
    window.open(`https://wa.me/${to}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <section className="bill-view">
      <div className="bill-print">
        <header className="bill-print-header">
          <div className="bill-owner">
            <strong>{role === 'owner' ? 'Owner' : 'Prepared by'}: {userName || '—'}</strong>
            <span>Phone: {shopPhone || '—'}</span>
            {customer && <span>Customer: {customer.name}{customer.phone ? ` · ${customer.phone}` : ''}</span>}
          </div>
          <div className="bill-brand">
            <strong>{shop}</strong>
            <span>QuickBill</span>
            <span>{dateLabel} · {timeLabel}</span>
          </div>
        </header>

        <table className="bill-print-table">
          <thead>
            <tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr>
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
          <tfoot>
            <tr><th colSpan={3}>Discount</th><td>− {rupees(bill.discount_paise)}</td></tr>
            <tr className="bill-grand-total"><th colSpan={3}>Grand total</th><td>{rupees(bill.total_paise)}</td></tr>
            <tr><th colSpan={3}>Payment type</th><td>{mode}</td></tr>
          </tfoot>
        </table>

        {bill.payment_mode === 'upi' && <UpiQr paise={bill.total_paise} />}

        <footer className="bill-print-footer">
          <span>{shop} · QuickBill</span>
          <span>Printed {printedAt}</span>
        </footer>
      </div>

      <div className="bill-screen no-print">
        <h2>{shop}</h2>
        <p>{date.toLocaleString('en-IN')}</p>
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
      </div>

      <p className="no-print">
        <button type="button" onClick={() => window.print()}>Print / Save PDF</button>{' '}
        <button type="button" onClick={share}>Share on WhatsApp</button>{' '}
        <Link to="/bill/new">New bill</Link>
      </p>
    </section>
  )
}