import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { supabase, shopId } from '../data'
import { db } from '../db'

type SettingsTab = 'shop' | 'upi' | 'catalogue'

// ── Main component ────────────────────────────────────────────────────────────

export default function Settings() {
  const [tab, setTab] = useState<SettingsTab>('shop')

  const tabStyle = (t: SettingsTab) => ({
    padding: '10px 20px', background: 'none', border: 'none',
    borderBottom: tab === t ? '2px solid var(--green)' : '2px solid transparent',
    marginBottom: -2, fontWeight: tab === t ? 700 : 400,
    color: tab === t ? 'var(--green)' : 'var(--muted)',
    cursor: 'pointer', fontSize: '1rem',
  })

  return (
    <section>
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ margin: 0 }}>Settings</h2>
        <p style={{ color: 'var(--muted)', margin: '4px 0 0', fontSize: '0.875rem' }}>
          Shop configuration — visible to owner only
        </p>
      </div>

      {/* Top-level tab switcher */}
      <div style={{ display: 'flex', borderBottom: '2px solid var(--line)', marginBottom: 24 }}>
        <button type="button" onClick={() => setTab('shop')} style={tabStyle('shop')}>🏪 Shop</button>
        <button type="button" onClick={() => setTab('upi')} style={tabStyle('upi')}>💳 UPI Numbers</button>
        <button type="button" onClick={() => setTab('catalogue')} style={tabStyle('catalogue')}>📦 Catalogue</button>
      </div>

      {tab === 'shop'      && <ShopContact />}
      {tab === 'upi'       && <UpiNumbers />}
      {tab === 'catalogue' && <CatalogueManager />}
    </section>
  )
}

// ── Shop tab ──────────────────────────────────────────────────────────────────

function ShopContact() {
  const [phone, setPhone] = useState('')
  const [upiId, setUpiId] = useState('')
  const [creditLimit, setCreditLimit] = useState('')
  const [smsReminderDays, setSmsReminderDays] = useState('30')
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const shop = shopId()

  useEffect(() => {
    supabase
      .from('shops')
      .select('phone, upi_id, credit_limit, sms_reminder_days')
      .eq('id', shop)
      .single()
      .then(({ data, error: err }) => {
        if (err) return setError(`Could not load shop details: ${err.message}`)
        setPhone(data.phone ?? '')
        setUpiId(data.upi_id ?? '')
        const limit = data.credit_limit == null ? '' : String(data.credit_limit)
        setCreditLimit(limit)
        setSmsReminderDays(String(data.sms_reminder_days ?? 30))
        localStorage.setItem(`creditLimit:${shop}`, limit)
        setLoaded(true)
      })
  }, [shop])

  async function save(e: { preventDefault(): void }) {
    e.preventDefault()
    const cleanUpi = upiId.trim()
    setSaved(false)
    if (phone && phone.length !== 10) return setError('Enter a 10 digit phone number.')
    if (cleanUpi && !/^[\w.-]+@[a-zA-Z][a-zA-Z0-9.-]*$/.test(cleanUpi))
      return setError('Enter a valid UPI ID, like shopname@okaxis.')
    const limit = creditLimit.trim() === '' ? null : Number(creditLimit)
    if (limit !== null && (!Number.isFinite(limit) || limit < 0))
      return setError('Enter a valid credit limit of zero or more.')
    const reminderDays = Number(smsReminderDays)
    if (!Number.isInteger(reminderDays) || reminderDays < 1 || reminderDays > 365)
      return setError('Enter a reminder day limit from 1 to 365.')

    setSaving(true); setError('')
    const { data, error: saveErr } = await supabase
      .from('shops')
      .update({
        phone: phone || null,
        upi_id: cleanUpi || null,
        credit_limit: limit,
        sms_reminder_days: reminderDays,
      })
      .eq('id', shop).select('id')
    setSaving(false)
    if (saveErr) return setError(saveErr.message)
    if (!data || data.length === 0) return setError('Not saved. Check the update policy on the shops table.')
    setUpiId(cleanUpi)
    localStorage.setItem(`creditLimit:${shop}`, limit === null ? '' : String(limit))
    setSaved(true)
  }

  return (
    <div className="card">
      <h3 style={{ margin: '0 0 16px' }}>Shop details</h3>
      <form onSubmit={save}>
        <label style={{ display: 'block', marginBottom: 12 }}>Phone number
          <input type="tel" inputMode="numeric" placeholder="9876543210"
            value={phone} disabled={!loaded}
            onChange={e => { setPhone(e.target.value.replace(/\D/g, '').slice(0, 10)); setSaved(false) }} />
        </label>
        <label style={{ display: 'block', marginBottom: 12 }}>UPI ID
          <input placeholder="shopname@okaxis" autoCapitalize="none"
            value={upiId} disabled={!loaded}
            onChange={e => { setUpiId(e.target.value); setSaved(false) }} />
        </label>
        <label style={{ display: 'block', marginBottom: 12 }}>Customer credit limit (₹)
          <input type="number" min="0" step="0.01" placeholder="Leave blank for no limit"
            value={creditLimit} disabled={!loaded}
            onChange={e => { setCreditLimit(e.target.value); setSaved(false) }} />
          <small style={{ display: 'block', color: 'var(--muted)' }}>
            Credit bills that exceed this limit are blocked. Cash and UPI are not affected.
          </small>
        </label>
        <label style={{ display: 'block', marginBottom: 12 }}>Automatic SMS reminder delay (days)
          <input type="number" min="1" max="365" step="1" required
            value={smsReminderDays} disabled={!loaded}
            onChange={e => { setSmsReminderDays(e.target.value); setSaved(false) }} />
          <small style={{ display: 'block', color: 'var(--muted)' }}>
            Reminders become eligible after this many days from the last repayment, or from the oldest credit bill if there has been no repayment.
          </small>
        </label>
        {error && <p style={{ color: '#c0392b', fontSize: '0.875rem' }}>{error}</p>}
        <button type="submit" className="primary" disabled={!loaded || saving}
          style={{ width: 'auto', padding: '10px 24px' }}>
          {saving ? 'Saving…' : saved ? '✓ Saved' : 'Save'}
        </button>
      </form>
    </div>
  )
}

// ── UPI Numbers tab ───────────────────────────────────────────────────────────

type UpiEntry = { id?: string; label: string; phone: string }
const blankEntry = (): UpiEntry => ({ label: '', phone: '' })

function UpiNumbers() {
  const [entries, setEntries] = useState<UpiEntry[]>([blankEntry()])
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    supabase.from('shop_upi_numbers').select('id, label, phone').eq('shop_id', shopId())
      .then(({ data }) => { if (data && data.length > 0) setEntries(data) })
  }, [])

  function updateEntry(idx: number, change: Partial<UpiEntry>) {
    setEntries(es => es.map((e, i) => i === idx ? { ...e, ...change } : e))
    setSaved(false)
  }

  async function save(e: { preventDefault(): void }) {
    e.preventDefault()
    const filled = entries.filter(e => e.phone.trim())
    for (const entry of filled) {
      if (entry.phone.replace(/\D/g, '').length !== 10) {
        setError(`"${entry.label || 'Unnamed'}" has an invalid phone number. Enter 10 digits.`)
        return
      }
    }
    setSaving(true); setError('')
    const shop = shopId()
    const { error: delErr } = await supabase.from('shop_upi_numbers').delete().eq('shop_id', shop)
    if (delErr) { setError(delErr.message); setSaving(false); return }
    if (filled.length > 0) {
      const toInsert = filled.map(e => ({
        shop_id: shop, label: e.label.trim() || 'UPI', phone: e.phone.replace(/\D/g, ''),
      }))
      const { error: insErr } = await supabase.from('shop_upi_numbers').insert(toInsert)
      if (insErr) { setError(insErr.message); setSaving(false); return }
    }
    localStorage.setItem('upiPhones', JSON.stringify(
      filled.map(e => ({ label: e.label.trim() || 'UPI', phone: e.phone.replace(/\D/g, '') }))
    ))
    setSaving(false); setSaved(true)
    setTimeout(() => setSaved(false), 3000)
    const { data } = await supabase.from('shop_upi_numbers').select('id, label, phone').eq('shop_id', shop)
    if (data) setEntries(data)
  }

  return (
    <div className="card">
      <h3 style={{ margin: '0 0 4px' }}>UPI payment numbers</h3>
      <p style={{ color: 'var(--muted)', fontSize: '0.85rem', margin: '0 0 16px' }}>
        These numbers appear as UPI QR codes on bills and WhatsApp reminders.
      </p>
      <form onSubmit={save}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, marginBottom: 8 }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--muted)', fontWeight: 600 }}>Label</span>
          <span style={{ fontSize: '0.8rem', color: 'var(--muted)', fontWeight: 600 }}>Phone (10 digits)</span>
          <span />
        </div>
        {entries.map((entry, idx) => (
          <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, marginBottom: 8 }}>
            <input placeholder="e.g. Owner, Counter" aria-label={`Label for entry ${idx + 1}`}
              value={entry.label} onChange={e => updateEntry(idx, { label: e.target.value })} />
            <input type="tel" inputMode="numeric" placeholder="9876543210"
              aria-label={`Phone for entry ${idx + 1}`} value={entry.phone} maxLength={10}
              onChange={e => updateEntry(idx, { phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} />
            <button type="button" aria-label={`Remove entry ${idx + 1}`}
              style={{ minHeight: 'auto', padding: '6px 10px' }}
              onClick={() => setEntries(es => es.length > 1 ? es.filter((_, i) => i !== idx) : es)}>✕</button>
          </div>
        ))}
        <button type="button" onClick={() => setEntries(es => [...es, blankEntry()])} style={{ marginBottom: 16 }}>
          + Add number
        </button>
        {error && <p style={{ color: '#c0392b', margin: '0 0 12px', fontSize: '0.875rem' }}>{error}</p>}
        <div>
          <button type="submit" className="primary" disabled={saving} style={{ width: 'auto', padding: '10px 24px' }}>
            {saving ? 'Saving…' : saved ? '✓ Saved' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  )
}

// ── Catalogue tab ─────────────────────────────────────────────────────────────

function CatalogueManager() {
  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? []
  const brands     = useLiveQuery(() => db.brands.toArray(), []) ?? []
  const varieties  = useLiveQuery(() => db.varieties.toArray(), []) ?? []

  const [tab, setTab] = useState<'categories' | 'brands' | 'varieties'>('categories')
  const [newName, setNewName] = useState('')
  const [newVarietyCat, setNewVarietyCat] = useState('')
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')

  async function add() {
    if (!newName.trim()) return
    if (tab === 'varieties' && !newVarietyCat) return alert('Select a category for this variety.')
    setSaving(true)
    try {
      const id = crypto.randomUUID()
      if (tab === 'categories') {
        await supabase.from('categories').insert({ id, name: newName.trim() })
        await db.categories.put({ id, name: newName.trim() })
      } else if (tab === 'brands') {
        await supabase.from('brands').insert({ id, name: newName.trim() })
        await db.brands.put({ id, name: newName.trim() })
      } else {
        await supabase.from('varieties').insert({ id, category_id: newVarietyCat, name: newName.trim() })
        await db.varieties.put({ id, category_id: newVarietyCat, name: newName.trim() })
      }
      setNewName('')
    } catch (err) { alert((err as Error).message) }
    setSaving(false)
  }

  async function saveEdit(id: string) {
    if (!editName.trim()) return
    setSaving(true)
    try {
      if (tab === 'categories') {
        await supabase.from('categories').update({ name: editName.trim() }).eq('id', id)
        await db.categories.update(id, { name: editName.trim() })
      } else if (tab === 'brands') {
        await supabase.from('brands').update({ name: editName.trim() }).eq('id', id)
        await db.brands.update(id, { name: editName.trim() })
      } else {
        await supabase.from('varieties').update({ name: editName.trim() }).eq('id', id)
        await db.varieties.update(id, { name: editName.trim() })
      }
      setEditingId(null)
    } catch (err) { alert((err as Error).message) }
    setSaving(false)
  }

  async function remove(id: string) {
    if (!confirm('Delete this entry? Items using it will lose this reference.')) return
    if (tab === 'categories') {
      await supabase.from('categories').delete().eq('id', id)
      await db.categories.delete(id)
    } else if (tab === 'brands') {
      await supabase.from('brands').delete().eq('id', id)
      await db.brands.delete(id)
    } else {
      await supabase.from('varieties').delete().eq('id', id)
      await db.varieties.delete(id)
    }
  }

  const items = tab === 'categories' ? [...categories].sort((a, b) => a.name.localeCompare(b.name))
    : tab === 'brands' ? [...brands].sort((a, b) => a.name.localeCompare(b.name))
    : [...varieties].sort((a, b) => a.name.localeCompare(b.name))

  const tabStyle = (t: typeof tab) => ({
    padding: '8px 18px', background: 'none', border: 'none',
    borderBottom: tab === t ? '2px solid var(--green)' : '2px solid transparent',
    marginBottom: -2, fontWeight: tab === t ? 700 : 400,
    color: tab === t ? 'var(--green)' : 'var(--muted)',
    cursor: 'pointer', fontSize: '0.9rem',
  })

  return (
    <div className="card">
      <h3 style={{ margin: '0 0 8px' }}>Catalogue</h3>
      <p style={{ color: 'var(--muted)', fontSize: '0.85rem', margin: '0 0 12px' }}>
        Manage categories, brands and varieties used when adding items.
      </p>

      <div style={{ display: 'flex', borderBottom: '2px solid var(--line)', marginBottom: 16 }}>
        {(['categories', 'brands', 'varieties'] as const).map(t => (
          <button key={t} type="button"
            onClick={() => { setTab(t); setNewName(''); setEditingId(null) }}
            style={tabStyle(t)}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {/* Add new */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        {tab === 'varieties' && (
          <select value={newVarietyCat} onChange={e => setNewVarietyCat(e.target.value)}
            style={{ flex: 1, minWidth: 140 }}>
            <option value="">Select category</option>
            {categories.sort((a, b) => a.name.localeCompare(b.name)).map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        )}
        <input placeholder={`New ${tab.slice(0, -1)} name`} value={newName}
          onChange={e => setNewName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && add()}
          style={{ flex: 2, minWidth: 160 }} />
        <button type="button" className="primary" onClick={add} disabled={saving}
          style={{ width: 'auto', padding: '8px 16px' }}>+ Add</button>
      </div>

      {/* List */}
      {items.length === 0
        ? <p style={{ color: 'var(--muted)', margin: 0 }}>None added yet.</p>
        : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0, borderRadius: 6, overflow: 'hidden' }}>
            {items.map((item, idx) => {
              const catName = tab === 'varieties'
                ? categories.find(c => c.id === (item as { category_id?: string }).category_id)?.name
                : null
              const isEven = idx % 2 === 0
              return (
                <div key={item.id} style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  padding: '8px 12px',
                  background: isEven ? '#f9fafb' : '#ffffff',
                  borderBottom: idx < items.length - 1 ? '1px solid var(--line)' : 'none',
                }}>
                  {editingId === item.id ? (
                    <>
                      <input value={editName} autoFocus style={{ flex: 1, margin: 0 }}
                        onChange={e => setEditName(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') saveEdit(item.id); if (e.key === 'Escape') setEditingId(null) }} />
                      <button type="button" onClick={() => saveEdit(item.id)} disabled={saving}
                        style={{ minHeight: 'auto', padding: '4px 10px', fontSize: '0.8rem', background: 'var(--green)', color: '#fff', border: 'none' }}>✓ Save</button>
                      <button type="button" onClick={() => setEditingId(null)}
                        style={{ minHeight: 'auto', padding: '4px 10px', fontSize: '0.8rem', background: 'var(--muted)', color: '#fff', border: 'none' }}>✕ Cancel</button>
                    </>
                  ) : (
                    <>
                      <span style={{ flex: 1 }}>
                        {item.name}
                        {catName && <span style={{ color: 'var(--muted)', fontSize: '0.8rem' }}> ({catName})</span>}
                      </span>
                      <button type="button" onClick={() => { setEditingId(item.id); setEditName(item.name) }}
                        style={{ minHeight: 'auto', padding: '4px 10px', fontSize: '0.8rem', background: 'var(--blue)', color: '#fff', border: 'none' }}>✏️ Edit</button>
                      <button type="button" onClick={() => remove(item.id)}
                        style={{ minHeight: 'auto', padding: '4px 10px', fontSize: '0.8rem', background: '#fee2e2', color: '#c0392b', border: 'none' }}>🗑️ Delete</button>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        )
      }
    </div>
  )
}
