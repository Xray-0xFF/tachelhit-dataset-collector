// Connection details of the local Supabase started with `npm run db:start`.
// Tests refuse to run against anything that is not on this machine.
import { execFileSync } from 'node:child_process'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const raw = execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const status = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1))
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(status.API_URL)) throw new Error('Tests only run on a local Supabase.')

export const url: string = status.API_URL
export const publishableKey: string = status.PUBLISHABLE_KEY
const options = { auth: { persistSession: false, autoRefreshToken: false } }

export const anon = () => createClient(url, publishableKey, options)
export const service = () => createClient(url, status.SECRET_KEY, options)

/** Creates a signed-in user. Only makes them an administrator when asked. */
export async function user(label: string, admin: boolean): Promise<SupabaseClient & { email: string; password: string }> {
  const email = `${label}-${crypto.randomUUID().slice(0, 8)}@example.test`
  const password = crypto.randomUUID()
  const { data, error } = await service().auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  if (admin) sql(`insert into public.admin_users (user_id) values ('${data.user.id}')`)
  const client = anon()
  const signIn = await client.auth.signInWithPassword({ email, password })
  if (signIn.error) throw signIn.error
  return Object.assign(client, { email, password })
}

export function sql(query: string): string {
  return execFileSync('psql', [status.DB_URL, '-XAtq', '-v', 'ON_ERROR_STOP=1', '-c', query], { encoding: 'utf8' }).trim()
}
