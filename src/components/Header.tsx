import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { logout } from '../data'
import { usePendingCount } from '../usePendingCount'

export default function Header() {
  const [open, setOpen] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const navigate = useNavigate()
  const pendingCount = usePendingCount()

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
          <button type="button" onClick={() => setConfirmLogout(true)}>
            Log out
          </button>
        </div>
      )}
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
    </header>
  )
}