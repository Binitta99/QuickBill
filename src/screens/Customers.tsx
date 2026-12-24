import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { shopId } from '../data'
import { whatsappReminderUrl } from '../whatsapp'

const rupees = (p: number) => `₹${(p / 100).toFixed(2)}`

export default function Customers() {
  const customers = useLiveQuery(() => db.customers.filter(c => c.shop_id === shopId()).toArray(), []) ?? []
  const dues = useLiveQuery(async () => ({
    bills: await db.bills.filter(b => b.shop_id === shopId() && b.payment_mode === 'credit').toArray(),
    payments: await db.payments.filter(p => p.shop_id === shopId()).toArray(),
  }), [])
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const query = search.trim().toLowerCase()
  const shown = customers
    .filter(c => c.name.toLowerCase().includes(query) || (c.phone ?? '').includes(query))
    .sort((a, b) => a.name.localeCompare(b.name))

  // pending = total of credit bills minus payments received
  const pending = (id: string) => {
    if (!dues) return 0
    return dues.bills.filter(b => b.customer_id === id).reduce((s, b) => s + b.total_paise, 0) -
      dues.payments.filter(p => p.customer_id === id).reduce((s, p) => s + p.amount_paise, 0)
  }

  async function add(e: { preventDefault(): void }) {
    e.preventDefault()
    if (!name.trim()) return alert('Enter a name.')
    if (phone.length !== 10) {
      setFormError('Enter a 10-digit phone number.')
      return
    }
    if (customers.some(c => c.phone === phone)) {
      setFormError('This phone number already exists.')
      return
    }

    setSaving(true)
    setFormError('')
    try {
      await db.customers.add({
        id: crypto.randomUUID(),
        shop_id: shopId(),
        name: name.trim(),
        phone,
        created_at: new Date().toISOString(),
        not_synced: 1,
      })
      setName('')
      setPhone('')
    } catch (err) {
      alert((err as Error).message)
    }
    setSaving(false)
  }

  return (
    <section>
      <h2>Customers</h2>

      <form onSubmit={add}>
        <input aria-label="Customer name" placeholder="Name" required
          value={name} onChange={e => setName(e.target.value)} />{' '}
        <input type="tel" inputMode="numeric" aria-label="Phone number" placeholder="Phone no"
          aria-invalid={!!formError} aria-describedby={formError ? 'customer-form-error' : undefined}
          value={phone} onChange={e => {
            setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
            setFormError('')
          }} />{' '}
        <button disabled={saving}>Add customer</button>
        {formError && <p id="customer-form-error" className="form-error" role="alert">{formError}</p>}
      </form>

      <p>
        <input type="search" aria-label="Search customers" placeholder="Search by name or phone"
          value={search} onChange={e => setSearch(e.target.value)} />
      </p>

      {shown.length === 0 ? (
        <p>No customers found.</p>
      ) : (
        <div className="sheet">
          <table>
            <thead>
              <tr><th>Name</th><th>Phone no</th><th>Pending amount</th><th>Reminder</th></tr>
            </thead>
            <tbody>
              {shown.map(c => {
                const bal = pending(c.id)
                return (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td>{c.phone ?? '—'}</td>
                    <td>{dues ? rupees(bal) : '…'}</td>
                    <td>
                      {c.phone && bal > 0 ? (
                        <a
                          href={whatsappReminderUrl(c.phone, c.name, bal)}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Send WhatsApp reminder to ${c.name}`}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 4,
                            background: '#25D366', color: '#fff', borderRadius: 6,
                            padding: '4px 10px', textDecoration: 'none',
                            fontWeight: 600, fontSize: '0.8rem', whiteSpace: 'nowrap',
                          }}
                        >
                          💬 Remind
                        </a>
                      ) : '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}