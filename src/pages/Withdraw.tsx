import { useState } from 'react'
import { Button, Field, Input, Notice } from '../components/ui'
import { useCatalogState } from '../lib/catalog'
import { useI18n } from '../lib/i18n'
import { errorKey, loadReceipts, saveReceipts, type Receipt } from '../lib/submit'
import { supabase } from '../lib/supabase'

export function Withdraw() {
  const { t } = useI18n()
  const { state, reload } = useCatalogState()
  const [record, setRecord] = useState('')
  const [code, setCode] = useState('')
  const [receipts, setReceipts] = useState<Receipt[]>(loadReceipts)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const contact = state.status === 'ready' ? state.settings.contact_info : null

  async function withdraw() {
    setBusy(true)
    const { data, error } = await supabase.rpc('withdraw_submission', { p_record_code: record, p_withdrawal_code: code })
    setBusy(false)
    setConfirming(false)
    if (error) return setResult({ ok: false, text: t(errorKey(error.message)) })
    if (!data.ok) return setResult({ ok: false, text: t(data.error === 'rate_limited' ? 'err_rate_limited' : 'withdraw_not_found') })
    const left = receipts.filter((r) => r.record_code !== data.record_code)
    saveReceipts(left)
    setReceipts(left)
    setRecord('')
    setCode('')
    reload()
    setResult({ ok: true, text: t('withdraw_done', { c: data.record_code }) })
  }

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-2xl sm:text-3xl">{t('withdraw_title')}</h1>
      <p className="mt-3 mb-6">{t('withdraw_text')}</p>
      <div aria-live="polite" className="mb-5">{result && <Notice tone={result.ok ? 'success' : 'error'}>{result.text}</Notice>}</div>
      <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); setResult(null); setConfirming(true) }}>
        <Field label={t('record_number')}><Input required dir="ltr" placeholder="TCH-000123" autoComplete="off" value={record} onChange={(e) => { setRecord(e.target.value); setConfirming(false) }} /></Field>
        <Field label={t('withdrawal_code')}><Input required dir="ltr" placeholder="XXXX-XXXX-XXXX" autoComplete="off" value={code} onChange={(e) => { setCode(e.target.value); setConfirming(false) }} /></Field>
        {confirming ? (
          <div className="rounded-md bg-clay-soft p-4">
            <p className="mb-3 font-medium text-clay">{t('withdraw_sure')}</p>
            <div className="flex flex-wrap gap-2"><Button look="danger" busy={busy} onClick={() => void withdraw()}>{t('withdraw_button')}</Button><Button look="secondary" disabled={busy} onClick={() => setConfirming(false)}>{t('cancel')}</Button></div>
          </div>
        ) : <Button type="submit" className="justify-self-start">{t('withdraw_title')}</Button>}
      </form>
      {receipts.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-2 text-lg">{t('on_device')}</h2>
          <ul className="border-t border-ink">
            {receipts.map((r) => (
              <li key={r.record_code} className="flex items-center justify-between gap-3 border-b border-line py-2">
                <span className="nums" dir="ltr">{r.record_code}</span>
                <Button look="quiet" aria-label={`${t('nav_withdraw')} ${r.record_code}`} onClick={() => { setRecord(r.record_code); setCode(r.withdrawal_code); setResult(null); setConfirming(true); window.scrollTo(0, 0) }}>{t('nav_withdraw')}</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {contact && <p className="mt-8 text-sm">{t('lost_code')} <bdi className="font-medium text-ink">{contact}</bdi></p>}
    </div>
  )
}
