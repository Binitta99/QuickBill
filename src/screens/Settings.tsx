import { useEffect, useState } from 'react'
import { supabase, shopId } from '../data'

type UpiEntry = { id?: string; label: string; phone: string }
const blankEntry = (): UpiEntry => ({ label: '', phone: '' })

export default function Settings() {
  const [entries, setEntries] = useState<UpiEntry[]>([blankEntry()])
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // Load existing numbers from shop_upi_numbers table
  useEffect(() => {
    supabase
      .from('shop_upi_numbers')
      .select('id, label, phone')
      .eq('shop_id', shopId())
      .then(({ data }) => {
        if (data && data.length > 0) setEntries(data)
      })
  }, [])

  function updateEntry(idx: number, change: Partial<UpiEntry>) {
    setEntries(es => es.map((e, i) => i === idx ? { ...e, ...change } : e))
    setSaved(false)
  }

  function addRow() {
    setEntries(es => [...es, blankEntry()])
  }

  function removeRow(idx: number) {
    setEntries(es => es.length > 1 ? es.filter((_, i) => i !== idx) : es)
  }

  async function save(e: { preventDefault(): void }) {
    e.preventDefault()
    const filled = entries.filter(e => e.phone.trim())

    for (const entry of filled) {
      const digits = entry.phone.replace(/\D/g, '')
      if (digits.length !== 10) {
        setError(`"${entry.label || 'Unnamed'}" has an invalid phone number. Enter 10 digits.`)
        return
      }
    }

    setSaving(true)
    setError('')

    const shop = shopId()

    // Delete all existing entries for this shop, then re-insert
    const { error: delErr } = await supabase
      .from('shop_upi_numbers')
      .delete()
      .eq('shop_id', shop)

    if (delErr) { setError(delErr.message); setSaving(false); return }

    if (filled.length > 0) {
      const toInsert = filled.map(e => ({
        shop_id: shop,
        label: e.label.trim() || 'UPI',
        phone: e.phone.replace(/\D/g, ''),
      }))

      const { error: insErr } = await supabase
        .from('shop_upi_numbers')
        .insert(toInsert)

      if (insErr) { setError(insErr.message); setSaving(false); return }
    }

    // Cache locally for offline WhatsApp reminders
    localStorage.setItem('upiPhones', JSON.stringify(
      filled.map(e => ({ label: e.label.trim() || 'UPI', phone: e.phone.replace(/\D/g, '') }))
    ))

    setSaving(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)

    // Reload fresh data with new ids
    const { data } = await supabase
      .from('shop_upi_numbers')
      .select('id, label, phone')
      .eq('shop_id', shop)
    if (data) setEntries(data)
  }

  return (
    <section>
      <div style={{ marginBottom: 24 }}>
        <h2 style={{ margin: 0 }}>Settings</h2>
        <p style={{ color: 'var(--muted)', margin: '4px 0 0', fontSize: '0.875rem' }}>
          Shop configuration — visible to owner only
        </p>
      </div>

      {/* ── UPI Payment Numbers ── */}
      <div className="card">
        <h3 style={{ margin: '0 0 4px' }}>UPI payment numbers</h3>
        <p style={{ color: 'var(--muted)', fontSize: '0.85rem', margin: '0 0 16px' }}>
          These numbers are shown as UPI QR codes on bills. Add one per account.
        </p>

        <form onSubmit={save}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, marginBottom: 8 }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--muted)', fontWeight: 600 }}>Label</span>
            <span style={{ fontSize: '0.8rem', color: 'var(--muted)', fontWeight: 600 }}>Phone (10 digits)</span>
            <span />
          </div>

          {entries.map((entry, idx) => (
            <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, marginBottom: 8 }}>
              <input
                placeholder="e.g. Owner, Counter"
                aria-label={`Label for entry ${idx + 1}`}
                value={entry.label}
                onChange={e => updateEntry(idx, { label: e.target.value })}
              />
              <input
                type="tel"
                inputMode="numeric"
                placeholder="9876543210"
                aria-label={`Phone for entry ${idx + 1}`}
                value={entry.phone}
                maxLength={10}
                onChange={e => updateEntry(idx, { phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
              />
              <button
                type="button"
                aria-label={`Remove entry ${idx + 1}`}
                style={{ minHeight: 'auto', padding: '6px 10px' }}
                onClick={() => removeRow(idx)}
              >✕</button>
            </div>
          ))}

          <button type="button" onClick={addRow} style={{ marginBottom: 16 }}>
            + Add number
          </button>

          {error && (
            <p style={{ color: '#c0392b', margin: '0 0 12px', fontSize: '0.875rem' }}>{error}</p>
          )}

          <div>
            <button type="submit" className="primary" disabled={saving}
              style={{ width: 'auto', padding: '10px 24px' }}>
              {saving ? 'Saving…' : saved ? '✓ Saved' : 'Save'}
            </button>
          </div>
        </form>
      </div>

      {/* ── Storage info ── */}
      {/* <StorageInfo /> */}
    </section>
  )
}

// function StorageInfo() {
//   const [info, setInfo] = useState<{ usage: string; quota: string; persistent: boolean } | null>(null)

//   useEffect(() => {
//     if (!navigator.storage?.estimate) return
//     navigator.storage.estimate().then(({ usage = 0, quota = 0 }) => {
//       const toMB = (b: number) => (b / 1024 / 1024).toFixed(1) + ' MB'
//       navigator.storage.persisted?.().then(persistent => {
//         setInfo({ usage: toMB(usage), quota: toMB(quota), persistent: persistent ?? false })
//       })
//     })
//   }, [])

//   if (!info) return null

//   return (
//     <div className="card">
//       <h3 style={{ margin: '0 0 12px' }}>Local storage</h3>
//       <div style={{ display: 'flex', gap: 24 }}>
//         <div>
//           <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Used</div>
//           <div style={{ fontWeight: 700, fontSize: '1.2rem' }}>{info.usage}</div>
//         </div>
//         <div>
//           <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Available</div>
//           <div style={{ fontWeight: 700, fontSize: '1.2rem' }}>{info.quota}</div>
//         </div>
//         <div>
//           <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Persistent</div>
//           <div style={{ fontWeight: 700, fontSize: '1.2rem', color: info.persistent ? '#16a34a' : '#c0392b' }}>
//             {info.persistent ? 'Yes ✓' : 'No'}
//           </div>
//         </div>
//       </div>
//       <p style={{ color: 'var(--muted)', fontSize: '0.8rem', margin: '12px 0 0' }}>
//         "Persistent" means the browser won't delete offline data under storage pressure.
//       </p>
//     </div>
//   )
// }
