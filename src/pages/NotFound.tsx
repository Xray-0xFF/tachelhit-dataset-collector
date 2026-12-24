import { ButtonLink } from '../components/ui'
import { useI18n } from '../lib/i18n'

export function NotFound() {
  const { t } = useI18n()
  return (
    <div className="py-12 text-center">
      <h1 className="mb-5 text-2xl">{t('not_found')}</h1>
      <ButtonLink to="/catalog">{t('to_catalog')}</ButtonLink>
    </div>
  )
}
