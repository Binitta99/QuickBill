import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../data'

export default function ResetPassword() {
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)

  // Supabase fires PASSWORD_RECOVERY event when the reset token in the URL is valid
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setReady(true)
    })
    return () => subscription.unsubscribe()
  }, [])

  async function save(e: { preventDefault(): void }) {
    e.preventDefault()
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return }
    if (password !== confirm) { setError('Passwords do not match.'); return }

    setSaving(true)
    setError('')
    const { error: err } = await supabase.auth.updateUser({ password })
    setSaving(false)

    if (err) { setError(err.message); return }

    // Password updated — send to login
    navigate('/login', { replace: true })
  }

  return (
    <main style={{
      minHeight: '100vh', display: 'flex',
      alignItems: 'center', justifyContent: 'center',
      background: 'var(--surface)', padding: 16,
    }}>
      <div style={{
        background: '#fff', borderRadius: 16, padding: 32,
        width: '100%', maxWidth: 400,
        boxShadow: '0 4px 24px rgba(0,0,0,0.08)',
      }}>
        <h2 style={{ margin: '0 0 8px' }}>Set new password</h2>
        <p style={{ color: 'var(--muted)', margin: '0 0 24px', fontSize: '0.875rem' }}>
          Enter a new password for your account.
        </p>

        {!ready ? (
          <p style={{ color: 'var(--muted)' }}>Verifying reset link…</p>
        ) : (
          <form onSubmit={save}>
            <label className="modal-label">New password
              <input
                type="password"
                placeholder="Min. 6 characters"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                minLength={6}
                autoFocus
              />
            </label>
            <label className="modal-label">Confirm password
              <input
                type="password"
                placeholder="Re-enter password"
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                required
              />
            </label>
            {error && (
              <p style={{ color: '#c0392b', fontSize: '0.875rem', margin: '0 0 12px' }}>{error}</p>
            )}
            <button type="submit" className="primary" disabled={saving} style={{ width: '100%' }}>
              {saving ? 'Saving…' : 'Update password'}
            </button>
          </form>
        )}
      </div>
    </main>
  )
}
