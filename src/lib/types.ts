export type TaskType = 'A' | 'B' | 'C' | 'T'
export type CatalogType = 'A' | 'B' | 'C'
export const CATALOG_TYPES: CatalogType[] = ['A', 'B', 'C']
export type LanguageCode = 'shi' | 'ary' | 'ar' | 'fr' | 'en'
export const LANGUAGES: LanguageCode[] = ['ary', 'ar', 'fr', 'en', 'shi']
export const OTHER_LANGUAGES: LanguageCode[] = ['ary', 'ar', 'fr', 'en']
export type Script = 'arabic' | 'tifinagh' | 'latin'
export type Status = 'pending' | 'approved' | 'rejected' | 'needs_correction' | 'withdrawn'
export type CheckState = 'unchecked' | 'verified' | 'issue'

export interface Category { id: string; name_ar: string; name_fr: string | null; name_en: string | null; opening_question_ar: string | null; sort_order: number }
export interface Topic {
  topic_id: string; category_id: string; title_ar: string; opening_question_ar: string | null
  supports_a: boolean; supports_b: boolean; supports_c: boolean; sort_order: number; is_active: boolean
}
export interface Progress { topic_id: string; task_type: CatalogType; received: number; pending: number; approved: number; target: number | null }
export interface Settings {
  submissions_open: boolean; enabled_scripts: Script[]; region_suggestions: string[]; allow_own_reading_text: boolean
  contact_info: string | null; intro_video_id: string | null; max_recording_seconds: number; daily_upload_limit_mb: number
}
export interface Passage { id: string; topic_id: string; text: string; script: Script; is_active: boolean; created_at: string }

export interface AudioRow {
  id: string; question_answer_id: string | null; storage_path: string; original_filename: string | null
  mime_type: string; file_size_bytes: number; duration_seconds: number | null; check_state: CheckState; is_verified: boolean
}
export interface TranscriptionRow {
  id: string; position: number; audio_file_id: string | null; kind: 'spoken' | 'reading_text'; reading_passage_id: string | null; /** Null when a speaker sent a recording without its text. */ original_text: string | null; reviewed_text: string | null; script: Script
  translation_text: string | null; translation_language: LanguageCode | null; reviewed_translation_text: string | null
  check_state: CheckState; is_verified: boolean
}
export interface QaRow {
  id: string; position: number; question_text: string; question_language: LanguageCode; answer_text: string; answer_script: Script
  alternative_answer: string | null; context: string | null; reviewed_question_text: string | null; reviewed_answer_text: string | null
  reviewed_alternative_answer: string | null; check_state: CheckState; is_verified: boolean
}
export interface TranslationRow {
  id: string; position: number; source_text: string; source_language: LanguageCode; target_text: string; target_language: LanguageCode
  shi_script: Script; context: string | null; reviewed_source_text: string | null; reviewed_target_text: string | null
  check_state: CheckState; is_verified: boolean
}
export interface SubmissionListRow {
  id: string; seq: number; record_code: string; topic_id: string | null; category_id: string | null; topic_title: string | null
  category_name_ar: string | null; category_name_en: string | null; task_type: TaskType; status: Status; dialect: string | null
  contributor_code: string | null; consent_public_release: boolean; consent_voice_synthesis: boolean; possible_duplicate: boolean
  submitted_at: string; updated_at: string; fully_verified: boolean
}
export interface ExportRecord extends SubmissionListRow {
  notes: string | null; consent_version: string; consented_at: string; last_reviewed_at: string | null
  audio_files: AudioRow[]; transcriptions: TranscriptionRow[]; question_answers: QaRow[]; translation_pairs: TranslationRow[]
}
