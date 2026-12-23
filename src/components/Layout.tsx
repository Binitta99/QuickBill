import { useEffect } from 'react'
import { NavLink, Navigate, Outlet } from 'react-router-dom'
import { shopId } from '../data'
import { seedItems } from '../seed'
import Header from './Header'
import '../App.css'

export default function Layout() {
  useEffect(() => {
    if (import.meta.env.DEV) seedItems().catch(console.error)
  }, [])

  if (!shopId()) return <Navigate to="/login" replace />
  const isOwner = localStorage.getItem('role') === 'owner'

  return (
    <>
      <main>
        <Header />
        <Outlet />
      </main>
      <nav className="bottom-nav" aria-label="Main">
        <NavLink to="/bill/new">Bill</NavLink>
        {isOwner && <NavLink to="/items">Items</NavLink>}
        <NavLink to="/ledger">Ledger</NavLink>
        <NavLink to="/summary">Summary</NavLink>
      </nav>
    </>
  )
}