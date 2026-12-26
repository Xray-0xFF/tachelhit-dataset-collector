# Design

## Who it is for

Two groups use this product. Contributors are Tachelhit speakers, mostly on phones, often opening a shared link once, and not necessarily at ease with forms. Reviewers work through a queue on a laptop and need density and speed. The interface is Arabic first and must also work in French and English.

## What was weak before

- Every page was white with thin lines, so the question, the task and the background looked equally important.
- On phones the topic filters filled the first screen, before any topic.
- On wide screens the question scrolled away while people recorded or typed the answer.
- Contributors were not told how many steps there were, or that a code comes at the end.
- Recordings used the browser's own grey player, which looks different everywhere and does not show silence.
- The overview gave the review queue the same weight as every other number. Dashboard tables scrolled sideways on phones.

## Directions compared

| Direction | For | Against |
| --- | --- | --- |
| 1. Register: the printed catalog, ruled lines only | Dense, faithful to the source | Reads as an administrative list; little invitation to speak |
| 2. **Question sheet and collection map** | The question is always the strongest thing on the page; progress is visible at a glance | Yellow must stay reserved for questions, or it loses its meaning |
| 3. Studio: one question and one button on a dark page | Strong focus while recording | Hides the 334 topics and the written tasks; heavy for reading |

Direction 2 was chosen. The recording panel borrows its focus from direction 3.

## System

**Colour has one meaning each.** Tokens are in `src/index.css`.

| Token | Meaning |
| --- | --- |
| `sun` #f5bd48 | A question, or a task waiting for someone (home, topic, review queue, "Pending") |
| `teal` #0c7565 | Go ahead, and work that has been collected |
| `clay` #ab3a24 | The microphone is on, or something is wrong |
| `ink` #14284b | Text and fixed structure (footer, dashboard sidebar, panels) |
| `mist`, `line`, `field` | Quiet surfaces, dividers, control borders |

Teal and ink come from the original catalog. The logo is unchanged. Text on `sun` is always `ink`.

**The box.** The catalog's A/B/C tick-boxes, also in the logo, are the only graphic device: contribution types, topic status, and the collection map (one square per topic, 334 in all). They always show real records, never decoration.

**Type.** IBM Plex Sans Arabic for all three languages and Noto Sans Tifinagh, as before, with weight 700 added for titles. Sizes: 14, 16, 18, 20, 24, 30, 48 px. Lines of text stay under about 70 characters.

**Space and shape.** Steps of 4 px. Content is at most 1152 px wide with 16 or 24 px margins. Corners are 4 px, tick-boxes 2 px. No shadows or gradients: surfaces are separated by colour or a line. A 2 px ink line opens a section and a 1 px grey line separates rows.

**Controls.** At least 44 px high, 48 to 64 px for the main action. The dashboard uses 36 to 44 px where rows are dense. One icon set, Lucide.

**States.** Hover darkens or underlines. Focus is a 3 px outline that turns ink on yellow and yellow on ink. Errors sit beside the field, in words. Selected choices are filled.

**Motion.** Colour transitions, the recording dot, the live sound level and loading spinners. All stop when the visitor asks for reduced motion.

**Breakpoints.** 640, 768 (dashboard lists become tables) and 1024 px (navigation opens, the question moves beside the form, categories become a side list).

## References

Opened and used:

- [NN/g on wizards](https://www.nngroup.com/articles/wizards/): show all steps, and name the next step on the button.
- [NN/g on form cognitive load](https://www.nngroup.com/articles/4-principles-reduce-cognitive-load/): one column, optional fields marked, errors beside the field.
- [NN/g on complex applications](https://www.nngroup.com/articles/complex-application-design/): in the dashboard, make the important item stand out and keep details on the same screen.
- [USWDS step indicator](https://designsystem.digital.gov/components/step-indicator/): three or more steps only, current step most prominent, completion stated for screen readers.
- [Laws of UX](https://lawsofux.com/): peak-end (the receipt page), Fitts (the record button), goal gradient (steps).
- [How Mozilla designed Common Voice](https://builtin.com/design-ux/mozilla-common-voice-crowdsourcing-human-speech): start without an account, and show progress against a goal.
- [SaaSFrame](https://www.saasframe.io/) dashboard, table and onboarding lists, and [Refero](https://refero.design/) dashboard and dialog lists: compact filter bars above tables, a fixed sidebar, one leading item per overview. Only the first few previews are visible without an account.

Opened, with little to use: [Mobbin](https://mobbin.com/) (home page only without an account), and [Siteinspire](https://www.siteinspire.com/) and [Awwwards](https://www.awwwards.com/) (read as text lists, not seen as images).

Could not be used: Land-book refused automated visits, Dribbble returned an empty page, and Google Fonts returned no content. The other sites on the original list were not opened.
