import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { logout, supabase } from '../data'
import { usePendingCount } from '../usePendingCount'

export default function Header() {
  const [open, setOpen] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [showChangePassword, setShowChangePassword] = useState(false)
  const navigate = useNavigate()
  const pendingCount = usePendingCount()

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwSaving, setPwSaving] = useState(false)
  const [pwError, setPwError] = useState('')
  const [pwSuccess, setPwSuccess] = useState(false)

  function openChangePassword() {
    setOpen(false)
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setPwError('')
    setPwSuccess(false)
    setShowChangePassword(true)
  }

  async function savePassword(e: { preventDefault(): void }) {
    e.preventDefault()
    if (newPassword.length < 6) { setPwError('New password must be at least 6 characters.'); return }
    if (newPassword !== confirmPassword) { setPwError('Passwords do not match.'); return }

    setPwSaving(true)
    setPwError('')

    // Re-authenticate with current password first to verify identity
    const email = localStorage.getItem('email') ?? ''
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email, password: currentPassword,
    })
    if (signInErr) {
      setPwError('Current password is incorrect.')
      setPwSaving(false)
      return
    }

    // Update to new password
    const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword })
    setPwSaving(false)

    if (updateErr) { setPwError(updateErr.message); return }

    setPwSuccess(true)
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
  }

  return (
    <header className="topbar"
      onKeyDown={e => {
        if (e.key === 'Escape') {
          setConfirmLogout(false)
          setOpen(false)
        }
      }}
      onBlur={e => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <h1>{localStorage.getItem('shopName') || 'QuickBill'}</h1>
      {pendingCount > 0 && (
        <span
          className="badge"
          title={`${pendingCount} change${pendingCount > 1 ? 's' : ''} pending sync`}
          aria-label={`${pendingCount} changes pending sync`}
        >
          ⏳ {pendingCount} pending
        </span>
      )}
      <button type="button" className="avatar" aria-label="Profile menu"
        aria-expanded={open}
        onClick={e => { e.currentTarget.focus(); setOpen(!open) }}>👤</button>
      {open && (
        <div className="dropdown">
          <strong>{localStorage.getItem('userName') || 'User'}</strong>
          <span>{localStorage.getItem('email')}</span>
          <span>Role: {localStorage.getItem('role')}</span>
          <button type="button" onClick={openChangePassword}>
            Change password
          </button>
          <button type="button" onClick={() => setConfirmLogout(true)}>
            Log out
          </button>
        </div>
      )}

      {/* ── Logout confirm ── */}
      {confirmLogout && (
        <div className="modal-backdrop" role="alertdialog" aria-modal="true"
          aria-labelledby="logout-confirm-title" aria-describedby="logout-confirm-message">
          <div className="modal-box">
            <h2 id="logout-confirm-title">Log out?</h2>
            <p id="logout-confirm-message">You need internet to sign in again.</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" style={{ flex: 1 }}
                onClick={() => setConfirmLogout(false)}>Cancel</button>
              <button type="button" className="primary" style={{ flex: 1 }} onClick={() => {
                setConfirmLogout(false)
                setOpen(false)
                logout()
                navigate('/login', { replace: true })
              }}>
                Log out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Change password modal ── */}
      {showChangePassword && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Change password">
          <div className="modal-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ margin: 0 }}>Change password</h3>
              <button type="button" aria-label="Close" onClick={() => setShowChangePassword(false)}
                style={{ minHeight: 'auto', padding: '4px 10px' }}>✕</button>
            </div>

            {pwSuccess ? (
              <>
                <p style={{ color: '#16a34a', fontWeight: 600 }}>✓ Password updated successfully!</p>
                <button type="button" className="primary" onClick={() => setShowChangePassword(false)}>
                  Done
                </button>
              </>
            ) : (
              <form onSubmit={savePassword}>
                <label className="modal-label">Current password
                  <input
                    type="password"
                    placeholder="Enter current password"
                    value={currentPassword}
                    onChange={e => setCurrentPassword(e.target.value)}
                    required
                    autoFocus
                  />
                </label>
                <label className="modal-label">New password
                  <input
                    type="password"
                    placeholder="Min. 6 characters"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    required
                    minLength={6}
                  />
                </label>
                <label className="modal-label">Confirm new password
                  <input
                    type="password"
                    placeholder="Re-enter new password"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    required
                  />
                </label>
                {pwError && (
                  <p style={{ color: '#c0392b', fontSize: '0.875rem', margin: '0 0 12px' }}>{pwError}</p>
                )}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => setShowChangePassword(false)} style={{ flex: 1 }}>
                    Cancel
                  </button>
                  <button type="submit" className="primary" disabled={pwSaving} style={{ flex: 2 }}>
                    {pwSaving ? 'Updating…' : 'Update password'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
