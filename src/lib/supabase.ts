import { createClient } from '@supabase/supabase-js'

export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? ''
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''
export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY)

if (SUPABASE_KEY.startsWith('sb_secret_')) {
  throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY holds a secret key. Replace it with the publishable key and revoke the secret one.')
}

export const supabase = createClient(SUPABASE_URL || 'http://localhost', SUPABASE_KEY || 'missing')
