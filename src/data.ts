import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

if (!supabaseUrl) throw new Error('Missing VITE_SUPABASE_URL in .env')
if (!supabaseAnonKey) throw new Error('Missing VITE_SUPABASE_ANON_KEY in .env')
if (supabaseAnonKey.startsWith('sb_secret_'))
  throw new Error('VITE_SUPABASE_ANON_KEY must be the public anon key, not a secret key.')

// One shared Supabase client for the whole app
export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Returns the shop UUID stored after login
export const shopId = () => localStorage.getItem('shop') ?? ''

// Returns the logged-in user's UUID stored after login
export const userId = () => localStorage.getItem('userId') ?? ''

export async function login(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error

  const member = await supabase
    .from('shop_members')
    .select('shop_id, role')
    .eq('user_id', data.user.id)
    .limit(1)
    .single()
  if (member.error) throw new Error('This login is not linked to a shop.')

  localStorage.setItem('shop', member.data.shop_id)
  localStorage.setItem('role', member.data.role)
  localStorage.setItem('userId', data.user.id)
}
