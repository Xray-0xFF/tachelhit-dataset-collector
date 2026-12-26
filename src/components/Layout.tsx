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
    <select aria-label={t('language')} value={lang} onChange={(e) => setLang(e.target.value as Lang)} className="min-h-11 rounded-md border border-line bg-white px-2 font-medium text-ink hover:border-ink">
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
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:bg-white focus:p-3">{t('skip')}</a>
      <header className="border-b border-line bg-white">
        <div className="wrap flex min-h-16 items-center gap-3">
          <Link to="/" className="me-auto flex min-h-11 items-center gap-2.5 font-semibold leading-tight text-ink"><Mark />{t('site_name')}</Link>
          <nav aria-label={t('menu')} className="hidden self-stretch lg:flex">
            {nav.map(([to, key]) => (
              <NavLink key={to} to={to} className={({ isActive }) => `flex items-center border-y-4 border-transparent px-3.5 text-ink transition-colors hover:border-b-line ${isActive ? 'border-b-teal! font-semibold' : ''}`}>{t(key)}</NavLink>
            ))}
          </nav>
          <LanguageSelect />
          <button type="button" aria-expanded={open} aria-controls="mobile-nav" aria-label={t('menu')} onClick={() => setOpen(!open)} className="-me-2 grid size-11 place-items-center text-ink lg:hidden">
            {open ? <X aria-hidden /> : <Menu aria-hidden />}
          </button>
        </div>
        {open && (
          <nav id="mobile-nav" aria-label={t('menu')} className="border-t border-line lg:hidden">
            {nav.map(([to, key]) => (
              <NavLink key={to} to={to} className={({ isActive }) => `flex min-h-13 items-center border-s-4 border-b border-b-line px-4 text-lg text-ink sm:px-6 ${isActive ? 'border-s-teal bg-teal-soft font-semibold' : 'border-s-transparent'}`}>{t(key)}</NavLink>
            ))}
          </nav>
        )}
      </header>
      <main id="main" className="flex-1"><Outlet /></main>
      <footer className="on-dark bg-ink text-white">
        <div className="wrap flex flex-wrap items-end justify-between gap-x-10 gap-y-6 py-8">
          <span lang="shi-Tfng" className="text-3xl leading-none tracking-wide text-sun sm:text-4xl">ⵜⴰⵛⵍⵃⵉⵜ</span>
          <ul className="flex flex-wrap gap-x-6">
            {nav.map(([to, key]) => <li key={to}><Link to={to} className="flex min-h-11 items-center underline-offset-4 hover:underline">{t(key)}</Link></li>)}
          </ul>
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
  if (state.status === 'error') return <div className="wrap py-10"><Notice tone="error" action={<Button look="secondary" onClick={reload}>{t('retry')}</Button>}>{t('load_failed')}</Notice></div>
  return children
}
