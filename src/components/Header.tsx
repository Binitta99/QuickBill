import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { logout } from '../data'
import { usePendingCount } from '../usePendingCount'

export default function Header() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const pendingCount = usePendingCount()

  return (
    <header className="topbar"
      onKeyDown={e => e.key === 'Escape' && setOpen(false)}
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
          <button type="button" onClick={() => {
            if (!confirm('Log out? You need internet to sign in again.')) return
            logout()
            navigate('/login', { replace: true })
          }}>Log out</button>
        </div>
      )}
    </header>
  )
}