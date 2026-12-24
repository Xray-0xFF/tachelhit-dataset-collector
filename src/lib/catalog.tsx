import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import type { CatalogType, Category, Progress, Settings, Topic } from './types'
import type { Lang } from './i18n'

interface Catalog {
  categories: Category[]; topics: Topic[]; settings: Settings
  topicById: Map<string, Topic>; categoryById: Map<string, Category>; progress: Map<string, Progress>
}
type State = { status: 'loading' } | { status: 'error' } | ({ status: 'ready' } & Catalog)

const Context = createContext<{ state: State; reload: () => void } | null>(null)
export const progressKey = (topic: string, type: CatalogType) => `${topic}:${type}`

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const reload = useCallback(async () => {
    const [c, t, s, p] = await Promise.all([
      supabase.from('catalog_categories').select('*').order('sort_order'),
      supabase.from('catalog_topics').select('*').eq('is_active', true).order('sort_order'),
      supabase.from('app_settings').select('*').single(),
      supabase.rpc('get_topic_progress'),
    ])
    if (c.error || t.error || s.error || p.error) {
      setState((old) => (old.status === 'ready' ? old : { status: 'error' }))
      return
    }
    const categories = c.data as Category[]
    const topics = t.data as Topic[]
    setState({
      status: 'ready', categories, topics, settings: s.data as Settings,
      topicById: new Map(topics.map((x) => [x.topic_id, x])),
      categoryById: new Map(categories.map((x) => [x.id, x])),
      progress: new Map((p.data as Progress[]).map((x) => [progressKey(x.topic_id, x.task_type), x])),
    })
  }, [])
  useEffect(() => void reload(), [reload])
  const value = useMemo(() => ({ state, reload: () => void reload() }), [state, reload])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useCatalogState() {
  const ctx = useContext(Context)
  if (!ctx) throw new Error('CatalogProvider is missing')
  return ctx
}
/** Use only below <CatalogGate>, which waits until the catalog is loaded. */
export function useCatalog(): Catalog {
  const { state } = useCatalogState()
  if (state.status !== 'ready') throw new Error('Catalog is not loaded')
  return state
}

export const supports = (t: Topic, type: CatalogType) => ({ A: t.supports_a, B: t.supports_b, C: t.supports_c })[type]
export const categoryName = (c: Category, lang: Lang) => (lang === 'fr' ? c.name_fr : lang === 'en' ? c.name_en : null) ?? c.name_ar

/** Loose form for searching: ignores vowel marks and common Arabic spelling variants. */
export function searchForm(text: string): string {
  return text.normalize('NFKD').replace(/[\p{M}\u0640]/gu, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').toLowerCase().trim()
}

export function searchTopics(topics: Topic[], categories: Map<string, Category>, query: string): Topic[] {
  const words = searchForm(query).split(/\s+/).filter(Boolean)
  if (!words.length) return topics
  return topics.filter((t) => {
    const c = categories.get(t.category_id)
    const haystack = searchForm([t.topic_id, t.title_ar, c?.name_ar, c?.name_fr, c?.name_en].filter(Boolean).join(' '))
    return words.every((w) => haystack.includes(w))
  })
}
