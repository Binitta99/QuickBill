import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { login, shopId } from '../data'
import { fullSync } from '../sync'

const homePage = () =>
  localStorage.getItem('role') === 'staff' ? '/bill/new' : '/summary'

export default function Login() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [signInError, setSignInError] = useState('')
  if (shopId() && !loading) return <Navigate to={homePage()} replace />

  return (
    <main className="login">
      <div className="login-layout">
        <section className="login-intro" aria-label="About QuickBill">
          <a className="login-brand" href="/" aria-label="QuickBill home">
            <img src="/logo.svg" alt="" />
            <span>QuickBill</span>
          </a>
          <div className="login-intro-copy">
            <span className="login-eyebrow">MADE FOR YOUR BUSINESS</span>
            <h1>Your shop, in good order.</h1>
            <p>Keep every sale, item, and customer moving smoothly — all in one place.</p>
          </div>
          <div className="login-feature-list" aria-label="QuickBill features">
            <div className="login-feature">
              <span className="login-feature-icon" aria-hidden="true">01</span>
              <span><strong>Make bills</strong><small>Fast checkout, less fuss</small></span>
            </div>
            <div className="login-feature">
              <span className="login-feature-icon" aria-hidden="true">02</span>
              <span><strong>Track your shop</strong><small>Items, customers, and ledger</small></span>
            </div>
          </div>
          <p className="login-intro-foot">Simple tools for the work you do every day.</p>
          <span className="login-decor login-decor-one" aria-hidden="true" />
          <span className="login-decor login-decor-two" aria-hidden="true" />
        </section>

        <section className="login-form-panel" aria-labelledby="login-title">
          <form className="login-card" onSubmit={async e => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            setSignInError('')
            try {
              await login(String(f.get('email')), String(f.get('password')))
              setLoading(true)
              fullSync()
                .catch(err => console.error('[sync] full sync failed:', err))
                .finally(() => navigate(homePage(), { replace: true }))
            } catch (err) {
              setSignInError((err as Error).message)
            }
          }}>
            <div className="login-heading">
              <span className="login-eyebrow">WELCOME BACK</span>
              <h2 id="login-title">Sign in to your shop</h2>
              <p>Enter your details to pick up where you left off.</p>
            </div>
            <label className="login-field">
              Email address
              <input name="email" type="email" placeholder="you@example.com" autoComplete="email" required />
            </label>
            <label className="login-field">
              Password
              <input name="password" type="password" placeholder="Enter your password" autoComplete="current-password" required />
            </label>
            {signInError && (
              <p className="login-error" role="alert">{signInError}</p>
            )}
            <button className="primary login-submit" disabled={loading}>
              Sign in <span aria-hidden="true">→</span>
            </button>
            <p className="login-secure"><span aria-hidden="true">●</span> Your shop data is private and secure</p>
          </form>
          <p className="login-copyright">QuickBill <span aria-hidden="true">·</span> Built for the everyday</p>
        </section>
      </div>

      {/* Full-screen loading overlay — shown while syncing after login */}
      {loading && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed', inset: 0,
            background: 'rgba(255,255,255,0.95)',
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center',
            gap: 12, zIndex: 999,
          }}
        >
          <div style={{ fontSize: '2.5rem' }}>⏳</div>
          <p style={{ fontWeight: 700, fontSize: '1.2rem', margin: 0 }}>Signing in…</p>
          <p style={{ color: 'var(--muted)', margin: 0, fontSize: '0.9rem' }}>Syncing your shop data</p>
        </div>
      )}
    </main>
  )
}
