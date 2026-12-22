import { useState } from 'react'
import { login, shopId } from './data'
import Items from './Items'

export default function App() {
  const [signedIn, setSignedIn] = useState(!!shopId())

  if (signedIn) {
    return (
      <main>
        <header><h1>QuickBill</h1></header>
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