import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useParams, Link } from 'react-router-dom'
import JsBarcode from 'jsbarcode'
import { db, billTotal } from '../db'
import { shopId, supabase } from '../data'
import UpiQr from '../components/UpiQr'

const rupees = (p: number) => `₹${(p / 100).toFixed(2)}`

type ShopMember = {
  name: string
  role: string
}

export default function BillView() {
  const { id = '' } = useParams()
  const role = localStorage.getItem('role')
  const userName = localStorage.getItem('userName') || ''
  const [ownerName, setOwnerName] = useState(role === 'owner' ? userName : '')
  const [ownerNameError, setOwnerNameError] = useState('')
  const barcodeRef = useRef<SVGSVGElement>(null)
  const data = useLiveQuery(async () => {
    const bill = await db.bills.get(id)
    const customer = bill?.customer_id ? await db.customers.get(bill.customer_id) : undefined
    return { bill, customer }
  }, [id])
  const barcodeBillId = data?.bill?.id

  useEffect(() => {
    if (role === 'owner') return
    let active = true

    async function loadOwnerName() {
      const { data, error } = await supabase.rpc('get_shop_members', {
        p_shop_id: shopId(),
      })
      if (!active) return
      if (error) {
        console.error('[bill] Could not load shop owner:', error.message)
        setOwnerNameError('Could not load the shop owner name.')
        return
      }
      const owner = (data as ShopMember[] | null)?.find(member => member.role === 'owner')
      setOwnerName(owner?.name ?? '')
    }

    void loadOwnerName().catch((error: unknown) => {
      console.error('[bill] Could not load shop owner:', error)
      if (active) setOwnerNameError('Could not load the shop owner name.')
    })

    return () => { active = false }
  }, [role])

  useEffect(() => {
    if (!barcodeBillId || !barcodeRef.current) return
    JsBarcode(barcodeRef.current, barcodeBillId, {
      format: 'CODE128',
      displayValue: false,
      lineColor: '#111',
      width: 1.5,
      height: 48,
      margin: 0,
    })
  }, [barcodeBillId])

  if (!data) return <p>Loading…</p>
  const { bill, customer } = data
  if (!bill) return <p>Bill not found. <Link to="/bill/new">New bill</Link></p>

  const shop = localStorage.getItem('shopName') || 'QuickBill'
  const shopPhone = localStorage.getItem('shopPhone') || ''
  const date = new Date(bill.created_at)
  const dateLabel = date.toLocaleDateString('en-IN')
  const timeLabel = date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  const printedAt = new Date().toLocaleString('en-IN')
  const mode = bill.payment_mode === 'upi' ? 'UPI' : bill.payment_mode === 'cash' ? 'Cash' : 'Credit'
  const subtotalPaise = billTotal(bill) + bill.discount_paise

  function share() {
    const text = [
      shop, date.toLocaleString('en-IN'),
      ...(customer ? [`Customer: ${customer.name}`] : []),
      ...bill!.lines.map(l =>
        `${l.name} ${l.quantity} ${l.unit} = ${rupees(Math.round(l.price_paise * l.quantity))}`),
      `Discount: ${rupees(bill!.discount_paise)}`,
      `Total: ${rupees(billTotal(bill!))} (${mode})`,
    ].join('\n')

    const to = customer?.phone ? `91${customer.phone}` : ''
    window.open(`https://wa.me/${to}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <section className="bill-view">
      <div className="bill-print">
        <header className="bill-print-header">
          <div className="bill-brand">
            <strong>{shop}</strong>
            <span>Phone: {shopPhone || '—'}</span>
            <span>{dateLabel} · {timeLabel}</span>
          </div>
        </header>

        <section className="bill-print-section bill-staff-section" aria-label="Owner and billing staff">
          <div className="bill-owner-detail"><span>Owner</span><strong>{ownerName || '—'}</strong></div>
          <div className="bill-billed-by-detail"><span>Billed by</span><strong>{userName || '—'}</strong></div>
        </section>

        <section className="bill-print-section" aria-label="Items and totals">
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
              <tr><th colSpan={3}>Total before discount</th><td>{rupees(subtotalPaise)}</td></tr>
              <tr><th colSpan={3}>Discount</th><td>− {rupees(bill.discount_paise)}</td></tr>
              <tr className="bill-grand-total"><th colSpan={3}>Final price</th><td>{rupees(billTotal(bill))}</td></tr>
            </tfoot>
          </table>
        </section>

        <section className="bill-print-section bill-payment-section" aria-label="Payment and customer">
          <div className="bill-receipt-details">
            <div><span>Payment type</span><strong>{mode}</strong></div>
            <div><span>Customer</span><strong>{customer?.name || '—'}</strong></div>
          </div>
          <div className="bill-barcode">
            <svg ref={barcodeRef} role="img" aria-label={`Barcode for bill ${bill.id}`} />
            <small>Bill ID: {bill.id}</small>
          </div>
          {bill.payment_mode === 'upi' && <UpiQr paise={billTotal(bill)} />}
        </section>

        <footer className="bill-print-footer">
          <strong>Thank you! Glad to see you again.</strong>
          <span>Printed {printedAt}</span>
        </footer>
      </div>

      {ownerNameError && <p className="form-error no-print" role="alert">{ownerNameError}</p>}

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
        <p><strong>Grand total: {rupees(billTotal(bill))}</strong></p>
        <p>Payment: {mode}</p>
        {bill.payment_mode === 'upi' && <UpiQr paise={billTotal(bill)} />}
      </div>

      <p className="no-print">
        <button type="button" onClick={() => window.print()}>Print / Save PDF</button>{' '}
        <button type="button" onClick={share}>Share on WhatsApp</button>{' '}
        <Link to="/bill/new">New bill</Link>
      </p>
    </section>
  )
}