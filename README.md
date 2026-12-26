# Tachelhit dataset collector

A website for collecting Tachelhit (Souss Amazigh) speech, questions and answers, readings and translations for research. Contributors need no account. The owner reviews every contribution in a private dashboard and exports approved data.

The topics come from `docs/source/tachelhit_ai_data_collection_catalog_ar.pdf`: 30 categories and 334 topics, kept in their original Arabic with their original numbers.

- **[Deploy it](docs/deployment.md)**: Supabase, Vercel, the first administrator, costs and limits
- **[Use the exports](docs/exports.md)**: file formats, naming, and how to split data for training
- **[Test results and known limits](docs/testing.md)**
- **[Design decisions and system](docs/design.md)**

## How it works

| Part | Technology |
| --- | --- |
| Website and dashboard | React, TypeScript, Vite, Tailwind CSS, Lucide icons |
| Database, sign-in, private audio | Supabase (PostgreSQL, Auth, Storage) |
| Hosting | Vercel, as static files. There is no server code to maintain. |

A contribution is saved in three steps:

1. The browser calls the database function `begin_submission`. It checks consent, topic, type, text and limits, then stores the text with the status `uploading` and returns the exact path for each audio file.
2. The browser uploads each file to its path. Storage refuses any other path, type or size.
3. The browser calls `finalize_submission`. The database checks that every file has arrived with the right size, and only then marks the contribution `pending`. The contributor sees a confirmation only after this.

If the connection drops, "Try again" continues the same contribution. Contributions that never finish stay out of every count and can be erased from the dashboard.

## Run it on your computer

You need Node.js 20.19 or newer and Docker.

```sh
npm install
npm run db:start                  # starts Supabase locally and loads the catalog
cp .env.example .env.local        # then fill in the two values printed by db:start
npm run dev                       # http://localhost:5173
```

To create a local administrator, follow step 3 of [the deployment guide](docs/deployment.md) with the local database. `npx supabase status` prints its address.

| Command | What it does |
| --- | --- |
| `npm run build` | Type check and production build |
| `npm test` | Unit tests |
| `npm run test:db` | Database and security tests, on the local Supabase only |
| `npm run test:e2e` | Browser tests, on the local Supabase only |
| `npm run db:reset` | Erases the local database and applies all migrations again |
| `npm run catalog:extract` | PDF to `catalog/catalog.json` (needs Python and `pip install pdfplumber`) |
| `npm run catalog:validate` | Checks the JSON against the PDF (needs `pdftotext` from poppler) |
| `npm run catalog:seed` | JSON to the SQL migration that loads the catalog |

## Where things are

```
catalog/                 catalog.json, plus French and English category labels
docs/                    guides and the source PDF
scripts/catalog/         extraction, validation, SQL generation
src/pages, components    public website
src/admin                dashboard, loaded only when /admin is opened
src/lib                  submission, audio, export and translation logic
supabase/migrations      tables, security rules, storage bucket, catalog
tests/                   unit, database and browser tests
```

## About the catalog

- **One opening question per category.** The PDF prints one for each of the 30 categories, not for each topic. Every topic shows its category's question.
- **All topics offer A, B and C.** The PDF prints three boxes beside each of the 334 topics. They are empty tick-boxes for tracking what has been collected (page 3 of the PDF explains this), so no topic is marked as excluding a type. The database can still restrict a topic: set `supports_a`, `supports_b` or `supports_c` to false.
- **One mark was read by eye.** The combined shadda and fatha has no text value inside the PDF. The three entries that contain it are listed under `manually_read` in `catalog.json`: the questions of categories 04 and 18, and topic 16.10. No entry was unreadable.
- **French and English category names** are interface labels written for this app, in `catalog/category-translations.json`. Please check them.

## Changing the consent text

The text is in `src/lib/policy.ts` and `src/lib/strings.ts` (keys starting with `consent_`). If its meaning changes, change `CONSENT_VERSION` in `src/lib/consent.ts` and add a migration in the same release:

```sql
update public.app_settings set consent_version = 'YYYY-MM-DD';
```

The database refuses consent given to any other version, so each record shows exactly what was agreed to.
