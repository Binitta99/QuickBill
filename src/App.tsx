import { useState } from 'react'
import { login, shopId } from './data'
import { fullSync } from './sync'
import { usePendingCount } from './usePendingCount'
import Items from './Items'

export default function App() {
  const [signedIn, setSignedIn] = useState(!!shopId())
  const pendingCount = usePendingCount()

  if (signedIn) {
    return (
      <main>
        <header>
          <h1>QuickBill</h1>
          {pendingCount > 0 && (
            <span
              className="badge"
              title={`${pendingCount} change${pendingCount > 1 ? 's' : ''} pending sync`}
              aria-label={`${pendingCount} changes pending sync`}
            >
              ⏳ {pendingCount} pending
            </span>
          )}
        </header>
        {localStorage.getItem('role') === 'owner'
          ? <Items />
          : <p>Signed in as staff. Billing comes next.</p>}
      </main>
    )
  }

  return (
    <main className="login">
      <form className="card" onSubmit={async e => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        try {
          await login(String(f.get('email')), String(f.get('password')))
          await fullSync()
          setSignedIn(true)
        } catch (err) {
          alert((err as Error).message)
        }
      }}>
        <h1>QuickBill</h1>
        <p className="muted">Sign in to your shop</p>
        <input name="email" type="email" placeholder="Email" required />
        <input name="password" type="password" placeholder="Password" required />
        <button className="primary">Sign in</button>
      </form>
    </main>
  )
}
