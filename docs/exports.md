# Dataset exports

Open **Export** in the dashboard, choose filters and press **Prepare export**. Only approved contributions are included unless you choose another status. Files with any other status carry it in their name, for example `tachelhit-PENDING-…`.

| Export | Formats | Contents |
| --- | --- | --- |
| All text records | CSV, JSON, JSONL | One row per transcription, question-answer pair or translation pair |
| Question-answer pairs | JSONL, CSV, JSON | For question answering |
| Translation pairs | JSONL, CSV, JSON | Aligned sentences |
| Audio manifest | CSV, JSON | One row per recording, with its text |
| Audio ZIP | ZIP | The original audio files, their manifest and a note of the filters used |

ZIP files are built in your browser. Sets above 150 MB are split into numbered parts, each with its own manifest. If one file cannot be downloaded, that archive is not made, so an archive is never silently incomplete.

## Names and codes

These follow pages 21 and 22 of the PDF.

- Audio: `TCH-000123_0402_NS_P0042.webm` means record, topic without its dot, data type, contributor.
- Data types: `NS` natural speech (A), `QA` question and answer (B), `RS` reading (C). `TR`, for translations, is an addition.
- Languages: `shi` Tachelhit, `ary` Darija, `ar` Arabic, `fr` French, `en` English.
- A submission with several recordings or pairs gives samples `TCH-000123-1`, `TCH-000123-2` and so on.

Topic IDs such as `04.02` are text. If a spreadsheet turns them into numbers, import the CSV with that column set to Text.

## Fields to understand

| Field | Meaning |
| --- | --- |
| `text`, `question`, `answer_tachelhit`, … | The reviewer's version if there is one, otherwise the contributor's |
| `text_original` | Always exactly what the contributor wrote |
| `text_was_corrected` | Whether a reviewer changed the text or its question or translation |
| `verified`, `text_verified` | A reviewer marked the text as verified. Approval alone does not set this. |
| `audio_verified` | A reviewer marked the recording as verified |
| `contributor_id` | One browser on one device. One person may have several, and a shared phone has one. |
| `duration_seconds` | Measured in the contributor's browser. It can be empty. |
| `consent_public_release`, `consent_voice_synthesis` | The contributor's separate choices |

In CSV files only, a cell beginning with `=`, `+`, `@`, or `-` followed by a character gets a leading apostrophe. This stops spreadsheet programs from running submitted text as a formula. JSON and JSONL contain the exact text, so use them for training.

## Before you use the data

- **Publishing:** set Consent to **Allowed for public release**. Everything else is for research use only.
- **Speech synthesis:** set Consent to **Allowed for voice synthesis**.
- **Withdrawals:** export again shortly before training or publishing, so that withdrawn records are left out.

## Suggested sets for each task

| Task | Export | Filters |
| --- | --- | --- |
| Speech recognition | Audio ZIP | Type A, and C if useful. Keep rows where `verified` and `audio_verified` are true. |
| Speech synthesis | Audio ZIP | Type C, voice synthesis consent. Prefer many recordings from few speakers in steady conditions. |
| Question answering | Question-answer JSONL | Type B, `verified` true. Several answers to one question can all be correct. |
| Translation | Translation JSONL | Type Translation, `verified` true |

```
dataset-v1/
  audio/            original files, unchanged
  manifest.json     recordings with text
  question-answer.jsonl
  translations.jsonl
  splits/           train.txt, validation.txt, test.txt: lists of contributor_id
  README            date, filters, consent, known gaps
```

**Split by speaker, not by recording.** Put all samples from one `contributor_id` into a single split. If the same voice appears in training and testing, results look better than they are. Because one person can have several IDs, listen for the same voice across splits, especially in the test set. For question answering and translation, also keep identical or nearly identical questions in one split.

**Audio formats.** Browser recordings are compressed (Opus in WebM, or AAC in M4A). The PDF recommends WAV, which browsers do not record directly. Contributors can upload WAV files, and for speech synthesis you should ask for them. Keep the originals and convert copies, for example:

```sh
ffmpeg -i in.webm -ar 16000 -ac 1 out.wav
```

How much data is enough depends on the task, the number and variety of speakers, and recording quality. This tool makes no claim that a given amount will train a good model.
