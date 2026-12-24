import { Menu, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useCatalogState } from '../lib/catalog'
import { useDocumentLanguage, useI18n, type Lang } from '../lib/i18n'
import { Button, Loading, Notice } from './ui'

const nav = [['/catalog', 'nav_catalog'], ['/translate', 'nav_translate'], ['/data-use', 'nav_policy'], ['/withdraw', 'nav_withdraw']] as const

function LanguageSelect() {
  const { lang, setLang, t } = useI18n()
  return (
    <select aria-label={t('language')} value={lang} onChange={(e) => setLang(e.target.value as Lang)} className="min-h-11 rounded-md border border-field bg-white px-2 text-ink">
      <option value="ar">العربية</option>
      <option value="fr">Français</option>
      <option value="en">English</option>
    </select>
  )
}

export function Mark() {
  return (
    <svg aria-hidden viewBox="0 0 30 10" className="h-2.5 w-7.5 shrink-0">
      <g fill="none" stroke="var(--color-ink)" strokeWidth="1.6"><rect x="1" y="1" width="8" height="8" /><rect x="11" y="1" width="8" height="8" /></g>
      <rect x="20.5" y="0.2" width="9.5" height="9.6" fill="var(--color-teal)" />
    </svg>
  )
}

export function Layout() {
  const { lang, t } = useI18n()
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  useDocumentLanguage(lang, t('site_name'))
  useEffect(() => {
    setOpen(false)
    window.scrollTo(0, 0)
  }, [pathname])
  const links = nav.map(([to, key]) => (
    <NavLink key={to} to={to} className={({ isActive }) => `flex min-h-11 items-center px-2 underline-offset-8 hover:underline ${isActive ? 'font-medium text-teal-dark underline decoration-2' : 'text-ink'}`}>{t(key)}</NavLink>
  ))
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-white focus:p-3">{t('skip')}</a>
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5">
          <Link to="/" className="me-auto flex min-h-11 items-center gap-2.5 font-semibold leading-tight text-ink"><Mark />{t('site_name')}</Link>
          <nav aria-label={t('menu')} className="hidden gap-3 md:flex">{links}</nav>
          <LanguageSelect />
          <button type="button" aria-expanded={open} aria-controls="mobile-nav" aria-label={t('menu')} onClick={() => setOpen(!open)} className="grid size-11 place-items-center text-ink md:hidden">
            {open ? <X aria-hidden /> : <Menu aria-hidden />}
          </button>
        </div>
        {open && <nav id="mobile-nav" aria-label={t('menu')} className="border-t border-line px-2 py-2 md:hidden">{links}</nav>}
      </header>
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:py-10"><Outlet /></main>
      <footer className="border-t border-line text-sm">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 px-4 py-4">
          <span lang="shi-Tfng" className="me-auto text-muted">ⵜⴰⵛⵍⵃⵉⵜ</span>
          <Link to="/data-use" className="flex min-h-11 items-center text-ink underline underline-offset-4">{t('read_policy')}</Link>
        </div>
      </footer>
    </div>
  )
}

/** Shows children only when the catalog has loaded. */
export function CatalogGate({ children }: { children: ReactNode }) {
  const { state, reload } = useCatalogState()
  const { t } = useI18n()
  if (state.status === 'loading') return <Loading label={t('loading')} />
  if (state.status === 'error') return <Notice tone="error" action={<Button look="secondary" onClick={reload}>{t('retry')}</Button>}>{t('load_failed')}</Notice>
  return children
}
