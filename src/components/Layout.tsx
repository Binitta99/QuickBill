import { NavLink, Navigate, Outlet } from 'react-router-dom'
import { shopId } from '../data'
import Header from './Header'
import UpdatePrompt from './UpdatePrompt'
import '../App.css'

const staffLinks = [
  { to: '/bill/new',   icon: '🧾', label: 'Bill' },
  { to: '/customers',  icon: '👥', label: 'Customers' },
  { to: '/ledger',     icon: '📒', label: 'Ledger' },
  { to: '/summary',    icon: '📊', label: 'Summary' },
]

const ownerLinks = [
  ...staffLinks,
  { to: '/items',    icon: '📦', label: 'Items' },
  { to: '/staff',    icon: '👥', label: 'Staff' },
  { to: '/settings', icon: '⚙️',  label: 'Settings' },
]

export default function Layout() {
  if (!shopId()) return <Navigate to="/login" replace />
  const isOwner = localStorage.getItem('role') === 'owner'
  const links = isOwner ? ownerLinks : staffLinks

  return (
    <div className="app-shell">
      <nav className="side-nav" aria-label="Main">
        {links.map(l => (
          <NavLink key={l.to} to={l.to}>
            <span aria-hidden="true">{l.icon}</span>{l.label}
          </NavLink>
        ))}
      </nav>
      <main>
        <Header />
        <UpdatePrompt />
        <Outlet />
      </main>
    </div>
  )
}
