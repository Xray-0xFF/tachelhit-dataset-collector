import type { Session } from '@supabase/supabase-js'
import { BarChart3, BookOpenText, Download, Inbox, LayoutDashboard, LogOut, Settings as Cog } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink, Route, Routes } from 'react-router'
import { Mark } from '../components/Layout'
import { Button, Field, Input, Loading, Notice } from '../components/ui'
import { CatalogProvider } from '../lib/catalog'
import { useDocumentLanguage } from '../lib/i18n'
import { supabase } from '../lib/supabase'
import { AdminGate, message } from './shared'
import { ExportPage } from './Export'
import { Overview } from './Overview'
import { Passages } from './Passages'
import { ProgressPage } from './Progress'
import { SettingsPage } from './Settings'
import { SubmissionDetail } from './SubmissionDetail'
import { Submissions } from './Submissions'

export default function AdminApp() {
  useDocumentLanguage('en', 'Admin · Tachelhit data collection')
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null)
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  const userId = session?.user.id
  useEffect(() => {
    setIsAdmin(null)
    if (!userId) return
    let current = true
    void supabase.rpc('am_i_admin').then(({ data, error }) => current && setIsAdmin(!error && data === true))
    return () => {
      current = false
    }
  }, [userId])

  if (session === undefined || (session && isAdmin === null)) return <Loading label="Loading…" />
  if (!session) return <Login />
  if (!isAdmin) {
    return (
      <main className="mx-auto max-w-md px-4 py-16">
        <Notice tone="error" action={<Button look="secondary" onClick={() => void supabase.auth.signOut()}>Sign out</Button>}>This account is not an administrator.</Notice>
      </main>
    )
  }
  return <CatalogProvider><Shell email={session.user.email ?? ''} /></CatalogProvider>
}

function Login() {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <main className="mx-auto max-w-sm px-4 py-16">
      <p className="mb-6 flex items-center gap-2.5 font-semibold text-ink"><Mark />Tachelhit data collection</p>
      <h1 className="mb-5 text-2xl">Administrator sign-in</h1>
      <form className="grid gap-4" onSubmit={async (e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        setBusy(true)
        setError(null)
        const { error } = await supabase.auth.signInWithPassword({ email: String(form.get('email')), password: String(form.get('password')) })
        setBusy(false)
        if (error) setError(error.code === 'invalid_credentials' ? 'The email or password is not correct.' : message(error))
      }}>
        <Field label="Email"><Input name="email" type="email" autoComplete="username" required /></Field>
        <Field label="Password"><Input name="password" type="password" autoComplete="current-password" required /></Field>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" busy={busy}>Sign in</Button>
      </form>
    </main>
  )
}

const nav = [
  ['/admin', 'Overview', LayoutDashboard], ['/admin/submissions', 'Submissions', Inbox], ['/admin/progress', 'Progress and targets', BarChart3],
  ['/admin/passages', 'Reading texts', BookOpenText], ['/admin/export', 'Export', Download], ['/admin/settings', 'Settings', Cog],
] as const

function Shell({ email }: { email: string }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[14.5rem_1fr]">
      <aside className="border-b border-line bg-mist lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:border-e lg:border-b-0">
        <NavLink to="/" className="flex items-center gap-2.5 px-4 pt-4 pb-2 font-semibold text-ink lg:pb-5"><Mark />Tachelhit data</NavLink>
        <nav aria-label="Administration" className="flex overflow-x-auto px-2 pb-2 lg:grid lg:gap-0.5">
          {nav.map(([to, label, Icon]) => (
            <NavLink key={to} to={to} end={to === '/admin'} className={({ isActive }) => `flex min-h-11 shrink-0 items-center gap-2.5 rounded-md px-3 text-[0.95rem] ${isActive ? 'bg-ink font-medium text-white' : 'text-ink hover:bg-line/60'}`}>
              <Icon aria-hidden className="size-4.5" />{label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center justify-between gap-2 px-4 pb-2 lg:mt-auto lg:block lg:py-4">
          <p className="truncate text-sm text-muted">{email}</p>
          <Button look="quiet" className="px-0! text-sm!" onClick={() => void supabase.auth.signOut()}><LogOut aria-hidden className="size-4" />Sign out</Button>
        </div>
      </aside>
      <main className="min-w-0 px-4 py-6 sm:px-7">
        <AdminGate>
          <Routes>
            <Route index element={<Overview />} />
            <Route path="submissions" element={<Submissions />} />
            <Route path="submissions/:id" element={<SubmissionDetail />} />
            <Route path="progress" element={<ProgressPage />} />
            <Route path="passages" element={<Passages />} />
            <Route path="export" element={<ExportPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<p>This page does not exist.</p>} />
          </Routes>
        </AdminGate>
      </main>
    </div>
  )
}
