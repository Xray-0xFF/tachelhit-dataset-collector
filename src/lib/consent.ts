/**
 * Version of the consent and data-use text. When the text changes in meaning,
 * change this date and add a migration that sets app_settings.consent_version
 * to the same value. The database refuses consent given to any other version.
 */
export const CONSENT_VERSION = '2026-12-24'
