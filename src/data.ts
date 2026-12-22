import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
)

export const shopId = () => localStorage.getItem('shop') ?? ''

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
}