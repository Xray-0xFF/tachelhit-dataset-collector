# Tests and known limits

Run on 28 December 2026, after adding several recordings per contribution, against a local Supabase (PostgreSQL 17, Auth, Storage) in Docker, with Chrome.

| Suite | Result | Covers |
| --- | --- | --- |
| `npm run catalog:validate` | 12 of 12 checks pass | 30 categories, 334 topics, unique IDs, counts against the PDF's own table of contents, and the letters of every title and question against a second PDF reader |
| `npm test` | 25 of 25 pass | Audio type detection, export formats, CSV escaping, form validation, YouTube links, search, translations |
| `npm run test:db` | 46 of 46 pass | Imported catalog, all contribution types, 14 kinds of invalid input, rate limit, storage rules, access control, review, progress, export, withdrawal |
| `npm run test:e2e` | 26 of 26 pass | Recording, several recordings in one contribution, the player's controls, replacement, uploads, dropped connection, consent, sign-in and sign-out, review, ZIP contents, the explainer video, layout from 320 to 1280 px, right-to-left, and automated WCAG 2.1 AA checks in three languages, including while recording, at review and on the receipt |

The page images of the PDF were also compared by eye with the extracted text.

The browser tests run the production build with the security headers from `vercel.json`. The microphone is simulated.

To run them: `npm run db:start`, fill in `.env.local`, then the commands above. With an installed Chrome, use `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`; otherwise run `npx playwright install chromium` first.

## Not tested

- **A deployed copy.** Nothing has been published to Supabase or Vercel yet. Follow step 5 of the deployment guide after the first deployment.
- **Real YouTube playback.** YouTube was replaced by a stand-in page in the test. Play your video once on the live site.
- **Safari and iPhones, Firefox, and real phones.** The code picks a recording format each browser supports, but only Chrome was run.
- **The language itself.** The French and Arabic interface text, the French and English category names and the data-use policy need a reader fluent in each. The policy is not legal advice.

## Known limits

- The server checks a file's size and declared type, not its content. The browser checks the content before upload, and the review page warns the administrator if a file is not what it claims to be.
- Files are limited to 25 MB. That is about 4 minutes of 48 kHz mono WAV, or over 30 minutes of a browser recording.
- The waveform is drawn only if the browser can decode the file. Playback works without it.
- Recording duration is reported by the contributor's browser.
- Text typed in a form is lost if the page is closed before sending.
- "Needs correction" is a note to reviewers. Contributors are anonymous, so they cannot be asked to fix anything.
- Exact duplicates are detected. Near-duplicates are not.
- The dashboard is in English only.
