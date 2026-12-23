import { createClient } from '@supabase/supabase-js'

export const shopId = () => localStorage.getItem('shop') ?? ''

export async function login(email: string, password: string) {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

  if (!supabaseUrl) {
    throw new Error('QuickBill setup is missing VITE_SUPABASE_URL. Add it to .env and restart the dev server.')
  }
  if (!supabaseAnonKey) {
    throw new Error('QuickBill setup is missing VITE_SUPABASE_ANON_KEY. Add it to .env and restart the dev server.')
  }
  if (supabaseAnonKey.startsWith('sb_secret_')) {
    throw new Error('VITE_SUPABASE_ANON_KEY must be the public anon/publishable key, not a secret key.')
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey)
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
}