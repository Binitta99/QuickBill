import { useEffect, useState } from 'react'
import { supabase, shopId } from '../data'

type StaffMember = {
  user_id: string
  email: string
  name: string
  role: string
  created_at: string
}

export default function Staff() {
  const [members, setMembers] = useState<StaffMember[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Add staff form state
  const [showAdd, setShowAdd] = useState(false)
  const [addEmail, setAddEmail] = useState('')
  const [addName, setAddName] = useState('')
  const [addPassword, setAddPassword] = useState('')
  const [addSaving, setAddSaving] = useState(false)
  const [addError, setAddError] = useState('')

  // Edit modal state
  const [editing, setEditing] = useState<StaffMember | null>(null)
  const [editName, setEditName] = useState('')
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState('')
  const [newPassword, setNewPassword] = useState('')

  // Remove confirm state
  const [removing, setRemoving] = useState<StaffMember | null>(null)
  const [removeWorking, setRemoveWorking] = useState(false)

  async function load() {
    setLoading(true)
    setError('')
    const { data, error: err } = await supabase.rpc('get_shop_members', {
      p_shop_id: shopId(),
    })
    setLoading(false)
    if (err) { setError(err.message); return }
    setMembers((data as StaffMember[]) ?? [])
  }

  useEffect(() => { load() }, [])

  // ── Add staff ─────────────────────────────────────────────────────────────

  async function addStaff(e: { preventDefault(): void }) {
    e.preventDefault()
    if (!addEmail.trim()) return
    if (addPassword.length < 8) { setAddError('Password must be at least 8 characters.'); return }

    setAddSaving(true)
    setAddError('')

    // Get current session JWT to pass to Edge Function
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { setAddError('Not logged in.'); setAddSaving(false); return }

    const res = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/add-staff`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
          'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({
          email: addEmail.trim(),
          password: addPassword,
          name: addName.trim(),
          shop_id: shopId(),
        }),
      }
    )

    const json = await res.json()
    setAddSaving(false)

    if (!res.ok || json.error) {
      setAddError(json.error ?? 'Failed to add staff.')
      return
    }

    // Success — reset form and reload list
    setAddEmail('')
    setAddName('')
    setAddPassword('')
    setShowAdd(false)
    await load()
  }

  // ── Edit name ─────────────────────────────────────────────────────────────

  function openEdit(member: StaffMember) {
    setEditing(member)
    setEditName(member.name ?? '')
    setEditError('')
    setNewPassword('')
  }

  async function saveEdit(e: { preventDefault(): void }) {
    e.preventDefault()
    if (!editing) return
    if (!editName.trim()) { setEditError('Name cannot be empty.'); return }
    if (newPassword && newPassword.length < 8) {
      setEditError('Password must be at least 8 characters.')
      return
    }

    setEditSaving(true)
    setEditError('')

    // Reset password via Edge Function if provided
    if (newPassword) {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { setEditError('Not logged in.'); setEditSaving(false); return }

      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/reset-staff-password`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session.access_token}`,
            'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({
            user_id: editing.user_id,
            password: newPassword,
            shop_id: shopId(),
          }),
        }
      )
      const json = await res.json()
      if (!res.ok || json.error) {
        setEditError(json.error ?? 'Failed to reset password.')
        setEditSaving(false)
        return
      }
    }

    // Update local display name
    setMembers(ms => ms.map(m =>
      m.user_id === editing.user_id ? { ...m, name: editName.trim() } : m
    ))
    setEditSaving(false)
    setEditing(null)
  }

  // ── Remove staff ──────────────────────────────────────────────────────────

  async function confirmRemove() {
    if (!removing) return
    setRemoveWorking(true)
    const { error: err } = await supabase
      .from('shop_members')
      .delete()
      .eq('shop_id', shopId())
      .eq('user_id', removing.user_id)

    setRemoveWorking(false)
    if (err) {
      alert(err.message)
    } else {
      setMembers(ms => ms.filter(m => m.user_id !== removing.user_id))
      setRemoving(null)
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  const staff = members.filter(m => m.role === 'staff')
  const owners = members.filter(m => m.role === 'owner')

  return (
    <section>
      {/* Page header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h2 style={{ margin: 0 }}>Staff</h2>
          <p style={{ color: 'var(--muted)', margin: '4px 0 0', fontSize: '0.875rem' }}>
            Manage who has access to this shop
          </p>
        </div>
        <button
          type="button"
          className="primary"
          style={{ width: 'auto', padding: '8px 20px' }}
          onClick={() => { setShowAdd(v => !v); setAddError('') }}
        >
          {showAdd ? '✕ Cancel' : '+ Add staff'}
        </button>
      </div>

      {error && (
        <div className="card" style={{ borderColor: '#fca5a5', background: '#fff5f5' }}>
          <p style={{ margin: 0, color: '#c0392b' }}>⚠️ {error}</p>
        </div>
      )}

      {/* ── Add staff panel ── */}
      {showAdd && (
        <div className="card">
          <h3 style={{ margin: '0 0 16px' }}>Add new staff member</h3>
          <form onSubmit={addStaff}>
            <label className="modal-label">Full name
              <input
                placeholder="e.g. Arun Kumar"
                value={addName}
                onChange={e => setAddName(e.target.value)}
              />
            </label>
            <label className="modal-label">Email address
              <input
                type="email"
                placeholder="staff@example.com"
                value={addEmail}
                onChange={e => setAddEmail(e.target.value)}
                required
              />
            </label>
            <label className="modal-label">Password
              <input
                type="password"
                placeholder="Min. 6 characters"
                value={addPassword}
                onChange={e => setAddPassword(e.target.value)}
                required
                minLength={6}
              />
            </label>
            {addError && (
              <p style={{ color: '#c0392b', margin: '0 0 12px', fontSize: '0.875rem' }}>⚠️ {addError}</p>
            )}
            <button type="submit" className="primary" disabled={addSaving}
              style={{ width: 'auto', padding: '10px 24px' }}>
              {addSaving ? 'Creating account…' : 'Create staff account'}
            </button>
          </form>
        </div>
      )}

      {loading
        ? <p style={{ color: 'var(--muted)' }}>Loading…</p>
        : (
          <>
            {/* ── Owners ── */}
            <div className="card">
              <h3 style={{ margin: '0 0 12px' }}>Owner</h3>
              {owners.map(m => (
                <div key={m.user_id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 40, height: 40, borderRadius: '50%',
                    background: '#176b3b', color: '#fff',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontWeight: 700, fontSize: '1.1rem', flexShrink: 0,
                  }}>
                    {(m.name || m.email)[0].toUpperCase()}
                  </div>
                  <div>
                    <div style={{ fontWeight: 600 }}>{m.name || '—'}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>{m.email}</div>
                  </div>
                  <span style={{
                    marginLeft: 'auto', background: '#dcfce7', color: '#166534',
                    borderRadius: 20, padding: '2px 10px', fontSize: '0.75rem', fontWeight: 600,
                  }}>Owner</span>
                </div>
              ))}
            </div>

            {/* ── Staff table ── */}
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--line)' }}>
                <h3 style={{ margin: 0 }}>
                  Staff
                  <span style={{ marginLeft: 8, color: 'var(--muted)', fontWeight: 400, fontSize: '0.9rem' }}>
                    ({staff.length})
                  </span>
                </h3>
              </div>

              {staff.length === 0
                ? <p style={{ padding: '20px', color: 'var(--muted)', margin: 0 }}>
                    No staff members yet. Click "+ Add staff" to create one.
                  </p>
                : (
                  <table className="items-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Joined</th>
                        <th aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {staff.map(m => (
                        <tr key={m.user_id}>
                          <td style={{ fontWeight: 500 }}>{m.name || '—'}</td>
                          <td style={{ color: 'var(--muted)', fontSize: '0.875rem' }}>{m.email}</td>
                          <td style={{ color: 'var(--muted)', fontSize: '0.875rem' }}>
                            {new Date(m.created_at).toLocaleDateString('en-IN')}
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 8 }}>
                              <button
                                type="button"
                                aria-label={`Edit ${m.name || m.email}`}
                                style={{ minHeight: 'auto', padding: '4px 12px', fontSize: '0.8rem' }}
                                onClick={() => openEdit(m)}
                              >Edit</button>
                              <button
                                type="button"
                                aria-label={`Remove ${m.name || m.email}`}
                                style={{
                                  minHeight: 'auto', padding: '4px 12px', fontSize: '0.8rem',
                                  background: '#fee2e2', color: '#c0392b', border: 'none',
                                }}
                                onClick={() => setRemoving(m)}
                              >Remove</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              }
            </div>
          </>
        )
      }

      {/* ── Edit modal ── */}
      {editing && (
        <div className="modal-backdrop" role="dialog" aria-modal="true"
          aria-label={`Edit ${editing.name || editing.email}`}>
          <div className="modal-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ margin: 0 }}>Edit staff</h3>
              <button type="button" aria-label="Close" onClick={() => setEditing(null)}
                style={{ minHeight: 'auto', padding: '4px 10px' }}>✕</button>
            </div>
            <form onSubmit={saveEdit}>
              <label className="modal-label">Email
                <input value={editing.email} disabled
                  style={{ background: 'var(--surface)', color: 'var(--muted)' }} />
              </label>
              <label className="modal-label">Display name
                <input
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  placeholder="Enter name"
                  required
                />
              </label>
              <div style={{ borderTop: '1px solid var(--line)', paddingTop: 14, marginBottom: 14 }}>
                <p style={{ margin: '0 0 8px', fontWeight: 600, fontSize: '0.9rem' }}>Reset password</p>
                <p style={{ color: 'var(--muted)', fontSize: '0.8rem', margin: '0 0 10px' }}>
                  Leave blank to keep the current password.
                </p>
                <label className="modal-label">New password
                  <input
                    type="password"
                    placeholder="Min. 8 characters (optional)"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    minLength={6}
                  />
                </label>
              </div>
              {editError && (
                <p style={{ color: '#c0392b', margin: '0 0 12px', fontSize: '0.875rem' }}>{editError}</p>
              )}
              <p style={{ color: 'var(--muted)', fontSize: '0.8rem', margin: '0 0 16px' }}>
                ℹ️ Name change is reflected here only. To update the login name, the staff member must update their own profile.
              </p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={() => setEditing(null)} style={{ flex: 1 }}>Cancel</button>
                <button type="submit" className="primary" disabled={editSaving} style={{ flex: 2 }}>
                  {editSaving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Remove confirm modal ── */}
      {removing && (
        <div className="modal-backdrop" role="alertdialog" aria-modal="true">
          <div className="modal-box">
            <h3 style={{ margin: '0 0 12px' }}>Remove staff member?</h3>
            <p style={{ margin: '0 0 20px' }}>
              <strong>{removing.name || removing.email}</strong> will lose access to this shop immediately.
              Their account is not deleted — only their shop access is removed.
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => setRemoving(null)} style={{ flex: 1 }}
                disabled={removeWorking}>Cancel</button>
              <button type="button" disabled={removeWorking} onClick={confirmRemove} style={{
                flex: 2, background: '#c0392b', color: '#fff',
                border: 'none', borderRadius: 8, padding: '10px', fontWeight: 600, cursor: 'pointer',
              }}>
                {removeWorking ? 'Removing…' : 'Yes, remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
