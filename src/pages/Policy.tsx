import { ButtonLink } from '../components/ui'
import { useCatalogState } from '../lib/catalog'
import { CONSENT_VERSION } from '../lib/consent'
import { useI18n } from '../lib/i18n'
import { policy } from '../lib/policy'

export function Policy() {
  const { lang, t } = useI18n()
  const { state } = useCatalogState()
  const contact = state.status === 'ready' ? state.settings.contact_info : null
  return (
    <article className="wrap grid gap-x-16 py-8 sm:py-10 lg:grid-cols-[23rem_minmax(0,1fr)]">
      <header className="mb-8 lg:sticky lg:top-6 lg:mb-0 lg:self-start">
        <h1 className="text-3xl">{t('policy_title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('policy_version', { v: CONSENT_VERSION })}</p>
        <nav aria-label={t('policy_title')} className="mt-5 hidden lg:block">
          <ol className="border-t-2 border-ink">{policy[lang].map(([heading], i) => <li key={heading} className="border-b border-line"><a href={`#p${i + 1}`} className="block py-2 text-[0.95rem] leading-snug text-ink underline-offset-4 hover:underline">{heading}</a></li>)}</ol>
        </nav>
      </header>
      <div className="max-w-2xl">
        {policy[lang].map(([heading, body], i) => (
          <section key={heading} id={`p${i + 1}`} className="mb-7 border-t border-line pt-5 first:border-t-2 first:border-ink">
            <h2 className="mb-1.5 text-xl">{heading}</h2>
            <p>{body}</p>
          </section>
        ))}
        {contact && <p className="mb-6">{t('lost_code')} <bdi className="font-medium text-ink">{contact}</bdi></p>}
        <ButtonLink look="secondary" to="/withdraw">{t('withdraw_title')}</ButtonLink>
      </div>
    </article>
  )
}
