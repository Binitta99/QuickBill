import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { login, shopId } from '../data'
import { fullSync } from '../sync'
import { supabase } from '../data'

const homePage = () =>
  localStorage.getItem('role') === 'staff' ? '/bill/new' : '/summary'

export default function Login() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [signInError, setSignInError] = useState('')

  // Forgot password state
  const [showForgot, setShowForgot] = useState(false)
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotSending, setForgotSending] = useState(false)
  const [forgotDone, setForgotDone] = useState(false)
  const [forgotError, setForgotError] = useState('')

  if (shopId() && !loading) return <Navigate to={homePage()} replace />

  async function sendResetEmail(e: { preventDefault(): void }) {
    e.preventDefault()
    if (!forgotEmail.trim()) return
    setForgotSending(true)
    setForgotError('')
    const { error } = await supabase.auth.resetPasswordForEmail(forgotEmail.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    setForgotSending(false)
    if (error) { setForgotError(error.message); return }
    setForgotDone(true)
  }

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
            <p style={{ textAlign: 'center', margin: '8px 0 0' }}>
              <button
                type="button"
                onClick={() => { setShowForgot(true); setForgotDone(false); setForgotError('') }}
                style={{
                  background: 'none', border: 'none', color: 'var(--muted)',
                  cursor: 'pointer', fontSize: '0.875rem', textDecoration: 'underline', padding: 0,
                }}
              >
                Forgot password?
              </button>
            </p>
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

      {/* Forgot password modal */}
      {showForgot && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Reset password">
          <div className="modal-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ margin: 0 }}>Reset password</h3>
              <button type="button" aria-label="Close" onClick={() => setShowForgot(false)}
                style={{ minHeight: 'auto', padding: '4px 10px' }}>✕</button>
            </div>

            {forgotDone ? (
              <>
                <p style={{ color: '#16a34a', fontWeight: 600 }}>✓ Reset link sent!</p>
                <p style={{ color: 'var(--muted)', fontSize: '0.875rem' }}>
                  Check <strong>{forgotEmail}</strong> for a password reset link.
                  It may take a minute to arrive.
                </p>
                <button type="button" className="primary" onClick={() => setShowForgot(false)}>
                  Done
                </button>
              </>
            ) : (
              <form onSubmit={sendResetEmail}>
                <p style={{ color: 'var(--muted)', fontSize: '0.875rem', margin: '0 0 16px' }}>
                  Enter your email address and we'll send you a link to reset your password.
                </p>
                <label className="modal-label">Email address
                  <input
                    type="email"
                    placeholder="you@example.com"
                    value={forgotEmail}
                    onChange={e => setForgotEmail(e.target.value)}
                    required
                    autoFocus
                  />
                </label>
                {forgotError && (
                  <p style={{ color: '#c0392b', fontSize: '0.875rem', margin: '0 0 12px' }}>{forgotError}</p>
                )}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => setShowForgot(false)} style={{ flex: 1 }}>Cancel</button>
                  <button type="submit" className="primary" disabled={forgotSending} style={{ flex: 2 }}>
                    {forgotSending ? 'Sending…' : 'Send reset link'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </main>
  )
}
