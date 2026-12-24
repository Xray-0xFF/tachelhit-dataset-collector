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

  return (
    <>
      <h1 className="text-2xl sm:text-3xl">{t('catalog_title')}</h1>
      <p className="mt-2">{t('catalog_intro')}</p>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {([['none', 'legend_none'], ['some', 'legend_some'], ['done', 'legend_done']] as const).map(([s, k]) => (
          <li key={s} className="flex items-center gap-2"><span aria-hidden><Box letter={t('letter_A')} state={s} /></span>{t(k)}</li>
        ))}
      </ul>

      <form role="search" onSubmit={(e) => e.preventDefault()} className="mt-6 grid gap-4 rounded-lg bg-mist p-4 sm:grid-cols-2">
        <Field label={t('search_label')}><Input type="search" dir="auto" value={q} placeholder={t('search_hint')} onChange={(e) => { setQ(e.target.value); set('q', e.target.value) }} /></Field>
        <Field label={t('category')}>
          <Select value={category} onChange={(e) => set('category', e.target.value)}>
            <option value="">{t('all_categories')}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.id} · {categoryName(c, lang)}</option>)}
          </Select>
        </Field>
        <Choice legend={t('filter_type')} name="type" value={type} onChange={(v) => set('type', v)}
          options={[{ value: '' as const, label: t('all') }, ...CATALOG_TYPES.map((x) => ({ value: x, label: t(`type_${x}`) }))]} />
        <label className="flex min-h-11 items-center gap-2.5 self-end"><input type="checkbox" className="size-5" checked={empty} onChange={(e) => set('empty', e.target.checked ? '1' : '')} />{t('only_empty')}</label>
      </form>

      <p role="status" className="mt-6 text-muted">{t('showing', { n: count })}</p>
      {count === 0 && (
        <div className="py-10 text-center"><p className="mb-4 text-ink">{t('no_results')}</p><Button look="secondary" onClick={() => { setQ(''); update({ q: '', category: '', type: '', empty: '' }) }}>{t('clear_filters')}</Button></div>
      )}
      {groups.map(({ c, topics: list }) => (
        <section key={c.id} aria-labelledby={`c-${c.id}`} className="mt-8 [contain-intrinsic-size:auto_600px] [content-visibility:auto]">
          <h2 id={`c-${c.id}`} className="flex items-baseline gap-3 border-b border-ink pb-2 text-lg"><span className="nums text-teal" dir="ltr">{c.id}</span>{categoryName(c, lang)}</h2>
          <ul>
            {list.map((x) => (
              <li key={x.topic_id} className="border-b border-line">
                <Link to={`/catalog/${x.topic_id}`} className="group flex min-h-12 items-center gap-3 py-2">
                  <span className="nums w-12 shrink-0 font-medium text-ink" dir="ltr">{x.topic_id}</span>
                  <span className="min-w-0 flex-1"><Ar className="group-hover:underline group-hover:underline-offset-4">{x.title_ar}</Ar></span>
                  <ProgressBoxes topic={x} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}
