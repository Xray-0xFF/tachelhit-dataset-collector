import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { strings, type StringKey } from './strings'

export type Lang = 'ar' | 'fr' | 'en'
const index = { ar: 0, fr: 1, en: 2 } as const
const isLang = (v: unknown): v is Lang => v === 'ar' || v === 'fr' || v === 'en'

function initialLang(): Lang {
  const fromLink = new URLSearchParams(location.search).get('lang')
  if (isLang(fromLink)) return fromLink
  try {
    const saved = localStorage.getItem('lang')
    if (isLang(saved)) return saved
  } catch {
    // Storage can be blocked. The choice is then not remembered.
  }
  const browser = navigator.languages?.map((l) => l.slice(0, 2)).find(isLang)
  return browser ?? 'ar'
}

export type T = (key: StringKey, values?: Record<string, string | number>) => string
export function translate(lang: Lang, key: StringKey, values: Record<string, string | number> = {}): string {
  return strings[key][index[lang]].replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''))
}

const I18n = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: T } | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setState] = useState<Lang>(initialLang)
  const setLang = useCallback((l: Lang) => {
    setState(l)
    try {
      localStorage.setItem('lang', l)
    } catch {
      // See above.
    }
  }, [])
  const value = useMemo(() => ({ lang, setLang, t: ((k, v) => translate(lang, k, v)) as T }), [lang, setLang])
  return <I18n.Provider value={value}>{children}</I18n.Provider>
}

export function useI18n() {
  const ctx = useContext(I18n)
  if (!ctx) throw new Error('I18nProvider is missing')
  return ctx
}

/** Sets the page language and direction, so Arabic lays out right to left. */
export function useDocumentLanguage(lang: Lang, title: string) {
  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
    document.title = title
  }, [lang, title])
}
