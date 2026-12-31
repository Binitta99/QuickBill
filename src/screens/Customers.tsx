import { useEffect, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, billTotal } from '../db'
import { shopId, supabase } from '../data'
import { openCustomerDoc, uploadDocs } from '../docsync'
import { whatsappReminderUrl } from '../whatsapp'

const rupees = (p: number) => `₹${p.toFixed(2)}`
const tooBig = (f?: File) => !!f && f.size > 2 * 1024 * 1024

export default function Customers() {
  const isOwner = localStorage.getItem('role') === 'owner'
  const data = useLiveQuery(async () => ({
    customers: await db.customers.toArray(),
    bills: await db.bills.where('payment_mode').equals('credit').toArray(),
    repayments: await db.repayments.toArray(),
    docs: await db.customerDocs.toArray(),
  }), [])
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [smsReminderConsent, setSmsReminderConsent] = useState(false)
  const [file, setFile] = useState<File>()
  const [search, setSearch] = useState('')
  const [cloudDocError, setCloudDocError] = useState<{
    customerId: string
    message: string
  }>()
  const [sendingReminderFor, setSendingReminderFor] = useState<string>()
  const [reminderFeedback, setReminderFeedback] = useState<{
    customerId: string
    kind: 'success' | 'error'
    message: string
  }>()

  useEffect(() => {
    const handleOnline = () => { void uploadDocs() }
    window.addEventListener('online', handleOnline)
    return () => window.removeEventListener('online', handleOnline)
  }, [])

  useEffect(() => {
    if (data) void uploadDocs()
  }, [data])

  const [page, setPage] = useState(1)
  const PAGE_SIZE = 10

  if (!data) return <p>Loading…</p>
  const { customers, bills, repayments, docs } = data

  const query = search.trim().toLowerCase()
  const filtered = customers
    .filter(c => c.name.toLowerCase().includes(query) || (c.phone ?? '').includes(query))
    .sort((a, b) => a.name.localeCompare(b.name))

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const shown = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  const pending = (id: string) =>
    bills.filter(b => b.customer_id === id).reduce((s, b) => s + billTotal(b), 0) -
    repayments.filter(p => p.customer_id === id).reduce((s, p) => s + p.amount, 0)

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    if (!name.trim()) return alert('Enter a name.')
    if (phone.length !== 10) return alert('Enter a 10-digit phone number.')
    if (customers.some(c => c.phone === phone)) return alert('This phone number already exists.')
    if (tooBig(file)) return alert('The file must be under 2 MB.')

    const id = crypto.randomUUID()
    try {
      await db.transaction('rw', db.customers, db.customerDocs, async () => {
        await db.customers.add({
          id,
          name: name.trim(),
          phone,
          address: address.trim() || undefined,
          sms_reminder_consent: smsReminderConsent,
          not_synced: 1,
        })
        if (file) await db.customerDocs.put({ customer_id: id, file })
      })
      setName('')
      setPhone('')
      setAddress('')
      setSmsReminderConsent(false)
      setFile(undefined)
      form.reset()
      uploadDocs()
    } catch (err) {
      alert((err as Error).message)
    }
  }

  async function attach(id: string, f?: File) {
    if (!f) return
    if (tooBig(f)) return alert('The file must be under 2 MB.')
    await db.customerDocs.put({ customer_id: id, file: f })
    uploadDocs()
  }

  async function updateSmsReminderConsent(customerId: string, consent: boolean) {
    try {
      await db.customers.update(customerId, { sms_reminder_consent: consent, not_synced: 1 })
    } catch (err) {
      alert((err as Error).message)
    }
  }

  async function sendReminderNow(customerId: string, customerName: string) {
    if (!window.confirm(`Send an SMS reminder to ${customerName} now? This bypasses the 30-day wait.`)) return
    setSendingReminderFor(customerId)
    setReminderFeedback(undefined)
    try {
      const { error } = await supabase.functions.invoke('send-credit-reminder-now', {
        body: {
          customer_id: customerId,
          shop_id: shopId(),
          request_id: crypto.randomUUID(),
        },
      })
      if (error) {
        let message = error.message
        if ('context' in error && error.context instanceof Response) {
          try {
            const body = await error.context.clone().json() as { error?: string }
            if (body.error) message = body.error
          } catch {
            // Keep the original Supabase error when the response is not JSON.
          }
        }
        throw new Error(message)
      }
      setReminderFeedback({
        customerId,
        kind: 'success',
        message: 'SMS accepted by Twilio.',
      })
    } catch (err) {
      setReminderFeedback({
        customerId,
        kind: 'error',
        message: (err as Error).message,
      })
    } finally {
      setSendingReminderFor(undefined)
    }
  }

  async function viewCustomerDoc(customerId: string, path?: string | null) {
    setCloudDocError(undefined)
    const result = await openCustomerDoc(customerId, path)
    if (result === 'missing') {
      setCloudDocError({ customerId, message: 'No uploaded ID proof was found.' })
    } else if (result === 'error') {
      setCloudDocError({ customerId, message: 'Could not load the uploaded ID proof. Check your connection.' })
    } else if (result === 'blocked') {
      setCloudDocError({ customerId, message: 'Allow pop-ups to view the uploaded ID proof.' })
    }
  }

  return (
    <section>
      <h2>Customers</h2>

      <form onSubmit={add}>
        <p><input aria-label="Customer name" placeholder="Name" required
          value={name} onChange={e => setName(e.target.value)} /></p>
        <p><input type="tel" inputMode="numeric" aria-label="Phone number" placeholder="Phone no" required
          value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} /></p>
        <p><input type="text" aria-label="Address" placeholder="Address" required
          value={address} onChange={e => setAddress(e.target.value)} /></p>
        {isOwner && (
          <label className="sms-reminder-option">
            <span className="sms-reminder-option__copy">
              <strong>Automatic SMS reminders</strong>
              <small>Send after the shop's configured day limit if a balance remains.</small>
            </span>
            <span className="sms-toggle">
              <input className="sms-toggle__input" type="checkbox" role="switch"
                checked={smsReminderConsent} aria-label="Enable automatic SMS reminders for this customer"
                onChange={e => setSmsReminderConsent(e.target.checked)} />
              <span className="sms-toggle__track" aria-hidden="true"><span /></span>
              <span className="sms-toggle__state">{smsReminderConsent ? 'On' : 'Off'}</span>
            </span>
          </label>
        )}
        <p><label>ID proof (photo or PDF){' '}
          <input type="file" accept="image/*,application/pdf" required
            onChange={e => setFile(e.target.files?.[0])} /></label></p>
        <button>Add customer</button>
      </form>

      <p><input type="search" aria-label="Search customers" placeholder="Search by name or phone"
        value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} /></p>

      {shown.length === 0 ? <p>No customers found.</p> : (
        <>
          <div className="sheet">
            <table>
              <thead>
                <tr><th>Name</th><th>Phone no</th><th>Address</th><th>ID proof</th><th>Pending amount</th><th>SMS reminder</th><th>Reminder</th></tr>
              </thead>
              <tbody>
                {shown.map(c => {
                const doc = docs.find(d => d.customer_id === c.id)
                const balance = pending(c.id)
                return (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td>{c.phone ?? '—'}</td>
                    <td>{c.address || '—'}</td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {(doc || c.id_proof_path) && (
                          <button type="button" aria-label={`View ID of ${c.name}`}
                            onClick={() => viewCustomerDoc(c.id, c.id_proof_path)}>View</button>
                        )}
                        {doc ? (
                          <>
                            <small style={{ color: doc.uploaded ? '#16a34a' : 'var(--muted)' }}>
                              {doc.uploaded ? '☁ Uploaded' : '⏳ Waiting to upload'}
                            </small>
                          <label style={{ fontSize: '0.8rem', color: 'var(--muted)', cursor: 'pointer' }}>
                            🔄 Replace
                            <input type="file" accept="image/*,application/pdf"
                              aria-label={`Replace ID of ${c.name}`}
                              style={{ display: 'none' }}
                              onChange={e => attach(c.id, e.target.files?.[0])} />
                          </label>
                          </>
                        ) : (
                          <input type="file" accept="image/*,application/pdf"
                            aria-label={`Upload ID of ${c.name}`}
                            onChange={e => attach(c.id, e.target.files?.[0])} />
                        )}
                        {cloudDocError?.customerId === c.id && (
                          <p className="form-error" role="alert" style={{ margin: 0, fontSize: '0.8rem' }}>
                            {cloudDocError.message}
                          </p>
                        )}
                      </div>


                    </td>
                    <td>{rupees(balance)}</td>
                    <td>
                      <div className="sms-reminder-actions">
                        {isOwner ? (
                          <label className="sms-toggle sms-toggle--compact">
                            <input className="sms-toggle__input" type="checkbox" role="switch"
                              aria-label={`Enable automatic SMS reminders for ${c.name}`}
                              checked={c.sms_reminder_consent === true} disabled={!c.phone}
                              onChange={e => { void updateSmsReminderConsent(c.id, e.target.checked) }} />
                            <span className="sms-toggle__track" aria-hidden="true"><span /></span>
                            <span className="sms-toggle__state">{c.sms_reminder_consent === true ? 'On' : 'Off'}</span>
                          </label>
                        ) : (
                          <span className={`sms-reminder-status ${c.sms_reminder_consent === true ? 'is-enabled' : 'is-disabled'}`}>
                            {c.sms_reminder_consent === true ? 'On' : 'Off'}
                          </span>
                        )}
                        {isOwner && c.phone && balance > 0 && c.sms_reminder_consent === true && (
                          <button
                            type="button"
                            className="sms-remind-now"
                            disabled={sendingReminderFor === c.id}
                            title="Send an SMS now, bypassing the 30-day wait."
                            onClick={() => { void sendReminderNow(c.id, c.name) }}
                          >
                            {sendingReminderFor === c.id ? 'Sending…' : 'Remind now'}
                          </button>
                        )}
                        {reminderFeedback?.customerId === c.id && (
                          <small
                            className={`sms-reminder-feedback is-${reminderFeedback.kind}`}
                            role={reminderFeedback.kind === 'error' ? 'alert' : 'status'}
                          >
                            {reminderFeedback.message}
                          </small>
                        )}
                      </div>
                    </td>
                    <td>
                      {c.phone && balance > 0 ? (
                        <a
                          href={whatsappReminderUrl(c.phone, c.name, balance)}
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

        {/* Pagination */}
        {totalPages > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 12, flexWrap: 'wrap' }}>
            {(() => {
              const pages: (number | '...')[] = []
              if (totalPages <= 7) {
                for (let i = 1; i <= totalPages; i++) pages.push(i)
              } else {
                const start = Math.max(2, page - 1)
                const end   = Math.min(totalPages - 1, page + 1)
                pages.push(1)
                if (start > 2) pages.push('...')
                for (let i = start; i <= end; i++) pages.push(i)
                if (end < totalPages - 1) pages.push('...')
                pages.push(totalPages)
              }
              return pages.map((p, idx) =>
                p === '...'
                  ? <span key={`e-${idx}`} style={{ padding: '0 4px', color: 'var(--muted)' }}>…</span>
                  : (
                    <button key={p} type="button" onClick={() => setPage(p)}
                      aria-label={`Page ${p}`} aria-current={p === page ? 'page' : undefined}
                      style={{
                        minHeight: 'auto', padding: '6px 11px', borderRadius: 6,
                        background: p === page ? 'var(--green)' : undefined,
                        color: p === page ? '#fff' : undefined,
                        fontWeight: p === page ? 700 : 400,
                      }}>
                      {p}
                    </button>
                  )
              )
            })()}
            <span style={{ fontSize: '0.8rem', color: 'var(--muted)', marginLeft: 8 }}>
              {filtered.length} customers
            </span>
          </div>
        )}
        </>
      )}
    </section>
  )
}
