import { createClient } from '@supabase/supabase-js'
import { requestNotificationPermission } from './notify'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

if (!supabaseUrl) throw new Error('Missing VITE_SUPABASE_URL in .env')
if (!supabaseAnonKey) throw new Error('Missing VITE_SUPABASE_ANON_KEY in .env')
if (supabaseAnonKey.startsWith('sb_secret_')) {
  throw new Error('VITE_SUPABASE_ANON_KEY must be the public anon key, not a secret key.')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

export const shopId = () => localStorage.getItem('shop') ?? ''
export const userId = () => localStorage.getItem('userId') ?? ''

export async function login(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error

  const member = await supabase
    .from('shop_members')
    .select('shop_id, role, shops(name, upi_id, phone, credit_limit)')
    .eq('user_id', data.user.id)
    .limit(1)
    .single()
  if (member.error) throw new Error('This login is not linked to a shop.')

  const { shops } = member.data as unknown as {
    shops: {
      name: string
      upi_id: string | null
      phone: string | null
      credit_limit: number | null
    } | null
  }

  localStorage.setItem('shop', member.data.shop_id)
  localStorage.setItem('role', member.data.role)
  localStorage.setItem('shopName', shops?.name ?? 'QuickBill')
  localStorage.setItem('shopPhone', shops?.phone ?? '')
  localStorage.setItem('upiId', shops?.upi_id ?? '')
  localStorage.setItem(
    `creditLimit:${member.data.shop_id}`,
    shops?.credit_limit == null ? '' : String(shops.credit_limit),
  )
  localStorage.setItem('userName', data.user.user_metadata.name ?? '')
  localStorage.setItem('email', data.user.email ?? '')
  localStorage.setItem('userId', data.user.id)

  // Request persistent storage silently — prevents the browser from evicting
  // IndexedDB under storage pressure. No UI needed; ignore if unsupported.
  navigator.storage?.persist?.().catch(() => {})

  // Request notification permission silently — needed for local sync/stock alerts.
  await requestNotificationPermission()
}

export function logout() {
  const keys = ['shop', 'role', 'shopName', 'shopPhone', 'upiId', 'userName', 'email', 'userId', 'upiPhones']
  Object.keys(localStorage)
    .filter(key => key.startsWith('sb-') || keys.includes(key))
    .forEach(key => localStorage.removeItem(key))
}