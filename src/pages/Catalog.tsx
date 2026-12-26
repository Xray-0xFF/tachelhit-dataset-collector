import { SlidersHorizontal } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Box, ProgressBoxes } from '../components/ProgressBoxes'
import { Ar, Button, Choice, Field, Input, Select } from '../components/ui'
import { categoryName, progressKey, searchTopics, supports, useCatalog } from '../lib/catalog'
import { useI18n } from '../lib/i18n'
import { currentParam, useQueryFilters } from '../lib/query'
import { CATALOG_TYPES, type CatalogType } from '../lib/types'

export function CatalogPage() {
  const { lang, t } = useI18n()
  const { categories, topics, categoryById, progress } = useCatalog()
  const [params, update] = useQueryFilters()
  // Kept here as well, so that fast typing never loses a letter.
  const [q, setQ] = useState(params.get('q') ?? '')
  useEffect(() => setQ(currentParam('q')), [params])
  const [open, setOpen] = useState(false)
  const category = params.get('category') ?? ''
  const type = (CATALOG_TYPES.find((x) => x === params.get('type')) ?? '') as CatalogType | ''
  const empty = params.get('empty') === '1'
  const set = (key: string, value: string) => update({ [key]: value })

  const query = useDeferredValue(q)
  const groups = useMemo(() => {
    const found = searchTopics(topics, categoryById, query).filter((x) =>
      (!category || x.category_id === category) && (!type || supports(x, type)) &&
      (!empty || (type ? [type] : CATALOG_TYPES).every((k) => !progress.get(progressKey(x.topic_id, k))?.received)))
    return categories.map((c) => ({ c, topics: found.filter((x) => x.category_id === c.id) })).filter((g) => g.topics.length)
  }, [topics, categories, categoryById, progress, query, category, type, empty])
  const count = groups.reduce((n, g) => n + g.topics.length, 0)

  const active = [category, type, empty].filter(Boolean).length
  const clear = () => { setQ(''); update({ q: '', category: '', type: '', empty: '' }) }
  const categoryButton = (id: string, name: string, n: number) => (
    <li key={id}>
      <button type="button" aria-pressed={category === id} onClick={() => set('category', id)}
        className={`flex min-h-9 w-full items-baseline gap-2.5 border-s-4 px-3 py-1.5 text-start text-[0.95rem] leading-snug text-ink ${category === id ? 'border-teal bg-teal-soft font-semibold' : 'border-transparent hover:bg-mist'}`}>
        {id && <span aria-hidden className="nums w-5 shrink-0 text-muted" dir="ltr">{id}</span>}<span className="flex-1">{name}</span><span aria-hidden className="nums text-sm text-muted">{n}</span>
      </button>
    </li>
  )
  const sizes = useMemo(() => topics.reduce((m, x) => m.set(x.category_id, (m.get(x.category_id) ?? 0) + 1), new Map<string, number>()), [topics])

  return (
    <>
      <div className="border-b border-line bg-mist">
        <div className="wrap py-7 sm:py-9">
          <h1 className="text-3xl">{t('catalog_title')}</h1>
          <p className="mt-1">{t('catalog_intro')}</p>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {([['none', 'legend_none'], ['some', 'legend_some'], ['done', 'legend_done']] as const).map(([s, k]) => (
              <li key={s} className="flex items-center gap-2"><span aria-hidden><Box letter={t('letter_A')} state={s} /></span>{t(k)}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className="wrap grid gap-x-10 py-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:py-8">
        <nav aria-label={t('category')} className="hidden lg:sticky lg:top-4 lg:block lg:max-h-[calc(100dvh-2rem)] lg:self-start lg:overflow-y-auto">
          <ul>{categoryButton('', t('all_categories'), topics.length)}{categories.map((c) => categoryButton(c.id, categoryName(c, lang), sizes.get(c.id) ?? 0))}</ul>
        </nav>

        <div className="min-w-0">
          <form role="search" onSubmit={(e) => e.preventDefault()} className="grid gap-4">
            <div className="flex items-end gap-2">
              <div className="flex-1"><Field label={t('search_label')}><Input type="search" dir="auto" className="min-h-12 rtl:placeholder:text-right" value={q} placeholder={t('search_hint')} onChange={(e) => { setQ(e.target.value); set('q', e.target.value) }} /></Field></div>
              <Button look="secondary" className="min-h-12 lg:hidden" aria-expanded={open} aria-controls="filters" onClick={() => setOpen(!open)}><SlidersHorizontal aria-hidden className="size-4" />{t('filters')}{active > 0 && <span className="nums grid size-6 place-items-center rounded-sm bg-teal text-sm text-white">{active}</span>}</Button>
            </div>
            <div id="filters" className={`${open ? 'grid' : 'hidden'} gap-4 rounded-md bg-mist p-4 lg:flex lg:flex-wrap lg:items-end lg:gap-x-6 lg:bg-transparent lg:p-0`}>
              <div className="lg:hidden">
                <Field label={t('category')}>
                  <Select value={category} onChange={(e) => set('category', e.target.value)}>
                    <option value="">{t('all_categories')}</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.id} · {categoryName(c, lang)}</option>)}
                  </Select>
                </Field>
              </div>
              <Choice legend={t('filter_type')} name="type" value={type} onChange={(v) => set('type', v)}
                options={[{ value: '' as const, label: t('all') }, ...CATALOG_TYPES.map((x) => ({ value: x, label: t(`type_${x}`) }))]} />
              <label className="flex min-h-11 items-center gap-2.5 text-ink"><input type="checkbox" className="size-5" checked={empty} onChange={(e) => set('empty', e.target.checked ? '1' : '')} />{t('only_empty')}</label>
            </div>
          </form>

          <div className="mt-5 flex min-h-11 flex-wrap items-center justify-between gap-x-4">
            <p role="status" className="font-medium text-ink">{t('showing', { n: count })}</p>
            {(active > 0 || q) && count > 0 && <Button look="quiet" className="px-0!" onClick={clear}>{t('clear_filters')}</Button>}
          </div>
          {count === 0 && (
            <div className="border-y border-line py-12 text-center"><p className="mb-4 text-lg text-ink">{t('no_results')}</p><Button look="secondary" onClick={clear}>{t('clear_filters')}</Button></div>
          )}
          {groups.map(({ c, topics: list }) => (
            <section key={c.id} aria-labelledby={`c-${c.id}`} className="mb-8 [contain-intrinsic-size:auto_600px] [content-visibility:auto]">
              <h2 id={`c-${c.id}`} className="flex items-baseline gap-3 border-b-2 border-ink py-2.5 text-lg"><span className="nums text-teal-dark" dir="ltr">{c.id}</span>{categoryName(c, lang)}</h2>
              <ul>
                {list.map((x) => (
                  <li key={x.topic_id} className="border-b border-line">
                    <Link to={`/catalog/${x.topic_id}`} className="group flex min-h-13 items-center gap-3 py-2 transition-colors hover:bg-sun-soft">
                      <span className="nums w-12 shrink-0 text-sm font-medium text-muted" dir="ltr">{x.topic_id}</span>
                      <span className="min-w-0 flex-1 text-[1.05rem] leading-snug font-medium text-ink"><Ar className="group-hover:underline group-hover:underline-offset-4">{x.title_ar}</Ar></span>
                      <ProgressBoxes topic={x} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </>
  )
}
