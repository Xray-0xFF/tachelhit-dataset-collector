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
    <article className="max-w-2xl">
      <h1 className="text-2xl sm:text-3xl">{t('policy_title')}</h1>
      <p className="mt-1 mb-8 text-sm text-muted">{t('policy_version', { v: CONSENT_VERSION })}</p>
      {policy[lang].map(([heading, body]) => (
        <section key={heading} className="mb-6">
          <h2 className="mb-1 text-lg">{heading}</h2>
          <p>{body}</p>
        </section>
      ))}
      {contact && <p className="mb-6">{t('lost_code')} <bdi className="font-medium text-ink">{contact}</bdi></p>}
      <ButtonLink look="secondary" to="/withdraw">{t('withdraw_title')}</ButtonLink>
    </article>
  )
}
