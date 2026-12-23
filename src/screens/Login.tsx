import { Navigate, useNavigate } from 'react-router-dom'
import { login, shopId } from '../data'
import { fullSync } from '../sync'

const homePage = () =>
  localStorage.getItem('role') === 'staff' ? '/bill/new' : '/summary'

export default function Login() {
  const navigate = useNavigate()
  if (shopId()) return <Navigate to={homePage()} replace />

  return (
    <main className="login">
      <form className="card" onSubmit={async e => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        try {
          await login(String(f.get('email')), String(f.get('password')))
          fullSync().catch(error => console.error('[sync] full sync failed:', error))
          navigate(homePage(), { replace: true })
        } catch (err) {
          alert((err as Error).message)
        }
      }}>
        <h1>QuickBill</h1>
        <p className="muted">Sign in to your shop</p>
        <input name="email" type="email" placeholder="Email" aria-label="Email" required />
        <input name="password" type="password" placeholder="Password" aria-label="Password" required />
        <button className="primary">Sign in</button>
      </form>
    </main>
  )
}