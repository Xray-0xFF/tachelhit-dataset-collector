# Deploy with Supabase and Vercel

You need a GitHub repository containing this code, a [Supabase](https://supabase.com) account and a [Vercel](https://vercel.com) account.

## 1. Create the database

1. In Supabase, create a project. Choose a European region for contributors in Morocco. Save the database password in a password manager.
2. On your computer, in this folder:

   ```sh
   npm install
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push --remote
   ```

   The project ref is the part before `.supabase.co` in the project URL. `--remote` matters: without it the command changes only a local copy. That last command creates the tables, the security rules, the private `recordings` bucket and the 334 topics.

3. Check it in the SQL Editor. This should return 30 and 334:

   ```sql
   select (select count(*) from catalog_categories), (select count(*) from catalog_topics);
   ```

Without a terminal, you can instead paste the files from `supabase/migrations` into the SQL Editor and run them in order. Do this once only, and do not mix it with `db push`.

### Updating a database that already exists

Each update adds new files to `supabase/migrations`. Run only the files you have not run yet, oldest first, **before** publishing the new website:

- If you used `db push`: run `npx supabase db push --remote` again. It applies only the new files.
- If you pasted the files into the SQL Editor: paste and run each new file once.

The 28 December 2026 update adds one file, `20261228000500_several_recordings.sql`. Existing contributions are kept, and the previous website keeps working until you publish the new one.

## 2. Turn off public sign-up

In Supabase, open **Authentication**, then the sign-in settings, and turn off **Allow new users to sign up**. An extra account would have no access to data anyway, but there is no reason to allow one. `supabase/config.jsonc` sets this only for the local copy.

## 3. Create the first administrator

1. In Supabase, open **Authentication → Users → Add user**. Enter your email and a long, unique password, and confirm the user automatically.
2. In the SQL Editor, run this with your own email:

   ```sql
   insert into public.admin_users (user_id)
   select id from auth.users where email = 'you@example.com';
   ```

   It should report one row. Nobody can do this from the website: the table accepts no writes through the public API.

To remove an administrator, delete their row from `admin_users`. To add a reviewer, repeat both steps. Reviewers have the same rights as you.

## 4. Publish the website

1. In Vercel, import the GitHub repository. Vercel detects Vite.
2. Add two environment variables from **Project Settings → API Keys** in Supabase:

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | `https://YOUR_PROJECT_REF.supabase.co` |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | the key that begins with `sb_publishable_` |

   Both are meant to be public. **Never** add the secret key (`sb_secret_…`) or the `service_role` key. This app does not use them.
3. Deploy. The variables are built into the site, so redeploy after changing them.

`vercel.json` already sets page routing and security headers. If you use a custom Supabase domain, add it to `connect-src` there.

## 5. Check before sharing

1. Open the site on a phone, choose a topic, record a few seconds and send.
2. Sign in at `/admin`, play the recording and approve it.
3. Export it, including the ZIP.
4. Withdraw it with its code, then press **Delete permanently** on the overview.
5. In **Settings**, add a public contact for people who lose their withdrawal code.
6. If you have an explainer video, paste its YouTube link in **Settings**. It must be public or unlisted, with embedding allowed. Then play it on the live site.
7. Read `/data-use` in all three languages and confirm it describes your project correctly.

Then share the link. Adding `?lang=ar`, `?lang=fr` or `?lang=en` opens the site in that language. A link straight to a topic also works, for example `/catalog/04.02`.

In-app browsers such as Facebook's sometimes block the microphone. The site then suggests opening the link in Chrome or Safari, or choosing an audio file.

## Costs and limits

Checked on 24 December 2026. See the current [Supabase](https://supabase.com/pricing) and [Vercel](https://vercel.com/docs/plans/hobby) pages.

| | Free plan | What it means here |
| --- | --- | --- |
| Supabase file storage | 1 GB | Roughly 20 hours of browser recordings, by calculation at 96 kbit/s. WAV files use up to about 8 times more. |
| Supabase database | 500 MB | Far more text than this project is likely to collect |
| Supabase traffic | 5 GB a month | Each playback and each audio export counts |
| Supabase inactivity | Paused after 1 week | Restore it from the Supabase dashboard. Your link does not work while paused. |
| Vercel Hobby traffic | 100 GB a month | Ample |

The next step up is Supabase Pro, from $25 a month with 100 GB of storage. Vercel Hobby is meant for personal, non-commercial projects.

The dashboard overview shows the storage used. **Settings** has a daily audio limit (300 MB by default) so that abuse cannot fill the storage overnight.

**Backups are your responsibility on the free plan.** Export regularly, including the audio ZIP, and keep a copy elsewhere. `npx supabase db dump --remote --data-only -f backup.sql` also saves the full database. That file holds private data, so never commit it.

## Security in brief

- Visitors can read only the catalog, active reading texts, public settings and progress counts. Every other table is closed to them by row level security.
- Even administrators change submissions only through database functions, which record who decided what and never overwrite the original text.
- Recordings are private. They open only with an administrator's session.
- Limits: 60 contributions an hour per device, 300 an hour per network address, 25 MB per file, and the daily audio limit. Addresses are stored only as salted hashes, for about a day.
- These limits slow abuse but do not stop a determined attacker. If you are targeted, turn off **Accept contributions** in Settings.

## Withdrawal and deletion

When a contributor withdraws, the text, notes, region and contributor link are deleted at once, and the audio leaves all lists and exports. The file itself is erased when an administrator presses **Delete permanently** on the overview, so check it regularly. Only the record number, dates and consent version remain, as page 22 of the catalog prescribes. Files you exported earlier are not changed: compare them with a fresh export before publishing or training.
