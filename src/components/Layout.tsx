import { NavLink, Navigate, Outlet } from 'react-router-dom'
import { shopId } from '../data'
import Header from './Header'
import '../App.css'

const links = [
  { to: '/bill/new', icon: '🧾', label: 'Bill' },
  { to: '/customers', icon: '👥', label: 'Customers' },
  { to: '/ledger', icon: '📒', label: 'Ledger' },
  { to: '/summary', icon: '📊', label: 'Summary' },
]

export default function Layout() {
  if (!shopId()) return <Navigate to="/login" replace />

  const shown = localStorage.getItem('role') === 'owner'
    ? [...links, { to: '/items', icon: '📦', label: 'Items' }]
    : links

  return (
    <>
      <nav className="side-nav" aria-label="Main">
        {shown.map(l => (
          <NavLink key={l.to} to={l.to}>
            <span aria-hidden="true">{l.icon}</span>{l.label}
          </NavLink>
        ))}
      </nav>
      <main>
        <Header />
        <Outlet />
      </main>
    </>
  )
}