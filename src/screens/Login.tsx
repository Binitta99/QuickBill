import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { login, shopId } from '../data'
import { fullSync } from '../sync'

const homePage = () =>
  localStorage.getItem('role') === 'staff' ? '/bill/new' : '/summary'

export default function Login() {
  const navigate = useNavigate()
  const [signedIn, setSignedIn] = useState(false)
  const [signInError, setSignInError] = useState('')
  if (shopId() && !signedIn) return <Navigate to={homePage()} replace />

  return (
    <main className="login">
      <form className="card" onSubmit={async e => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        setSignInError('')
        try {
          await login(String(f.get('email')), String(f.get('password')))
          fullSync().catch(error => console.error('[sync] full sync failed:', error))
          setSignedIn(true)
        } catch (err) {
          setSignInError((err as Error).message)
        }
      }}>
        <h1>QuickBill</h1>
        <p className="muted">Sign in to your shop</p>
        <input name="email" type="email" placeholder="Email" aria-label="Email" required />
        <input name="password" type="password" placeholder="Password" aria-label="Password" required />
        <button className="primary">Sign in</button>
      </form>
      {signedIn && (
        <div className="modal-backdrop" role="alertdialog" aria-modal="true"
          aria-labelledby="signin-success-title" aria-describedby="signin-success-message">
          <div className="modal-box">
            <h2 id="signin-success-title">Sign-in successful</h2>
            <p id="signin-success-message">You’re signed in to your shop.</p>
            <button type="button" className="primary" autoFocus
              onClick={() => navigate(homePage(), { replace: true })}>
              Continue
            </button>
          </div>
        </div>
      )}
      {signInError && (
        <div className="modal-backdrop" role="alertdialog" aria-modal="true"
          aria-labelledby="signin-error-title" aria-describedby="signin-error-message">
          <div className="modal-box">
            <h2 id="signin-error-title">Sign-in failed</h2>
            <p id="signin-error-message">{signInError}</p>
            <button type="button" className="primary" autoFocus
              onClick={() => setSignInError('')}>
              OK
            </button>
          </div>
        </div>
      )}
    </main>
  )
}