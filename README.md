# Leitner Words

A private, offline-first flashcard app with the five-box Leitner system. Choose the language you know and the one you want to learn from Persian, English, Italian, German, and French. Use **My courses** to switch between language pairs. Each course keeps its own review queue, settings, and word lists.

To remove a course and its saved progress, open the course and choose **Settings → Your data → Remove course**. You can download a backup from the same section for later restoration.

The interface is available in English, Persian, Italian, German, and French. You can change it from the course screens or **Settings → Appearance** independently of your study languages.

All 20 language pairs have built-in vocabulary. Persian speakers can use the original English (6,255 words), Italian (6,095), German (6,081), and French (6,088) banks. The other sixteen courses each contain 6,000 entries. They combine the existing vocabulary and everyday starter words with dictionary translations, prioritizing entries from the original learner banks and frequently used words from subtitle corpora. Each course also accepts CSV or pasted vocabulary.

## Run it

It's a static site with no build step. ES modules and the service worker need an `http://` origin, so opening `index.html` from disk won't work.

```sh
python tools/serve.py        # http://localhost:8000
```

`tools/serve.py` exists because Windows often serves `.js` as `text/plain`, and browsers refuse to run modules sent that way. Any static host works: GitHub Pages, Netlify, Cloudflare Pages.

## How it works

- **Leitner boxes.** A correct answer moves a word up one box (a new word you already know goes straight to Box 2). A wrong answer or a timeout sends it back to Box 1. Boxes are reviewed every 1, 2, 4, 8 and 16 days.
- **Daily session.** Due words come first, lowest box first. Any remaining slots are filled with new words: first from your enabled word lists, then from the built-in words, starting at the chosen CEFR level and taking the most frequent words first.
- **Word lists.** Settings → Word lists lets you switch the built-in words and each list on or off. A switched-off list keeps its progress. Deleting a list removes its words and their progress.
  - *Ready-made English lists:* GRE vocabulary and Phrasal verbs, added with one tap.
  - *Your own lists:* enter one `word, meaning` per line, with the language being learned in the first column. An optional last column in `/slashes/` carries a pronunciation guide. Download a template from the course’s word-list settings. Lists with a single eligible meaning use a reveal-and-rate card.
- **IELTS topics.** About 400 built-in English words carry a topic label. The Italian, German, and French banks include articles and word forms where available.
- **Distractors.** Each question's four wrong options mix look-alike words (adapt/adopt/adept) with words that share the answer's part of speech and level. Words from a list are tested against other words in the same list, and topic words against the same topic. Options whose meanings overlap the answer's are excluded.
- **Storage.** Each course is stored in `localStorage` under `leitner:course:<source>-<target>`. Existing users of the original PWA on the same origin open directly into their migrated Persian → English course. After switching courses, the PWA opens the most recently used course on the next launch. For a version hosted on another origin, use **Restore from backup** on **My courses** or under **Settings → Your data** to open its JSON backup.
- **Audio.** The app uses browser speech synthesis. Persian playback requires a local Persian voice, and imported Persian words can include a pronunciation guide for use on any device. When Persian is the language you know, the card offers Persian audio after the answer.

## Project layout

```
index.html, manifest.webmanifest, sw.js
css/app.css             design tokens, light/dark themes, all motion
js/main.js              boot + routes
js/languages.js         language and course definitions
js/store.js             course storage and backup migration
js/leitner.js           boxes, intervals, session building
js/words.js             active words (bank + lists), distractor selection
js/wordlists.js         parsing, CSV export and template for word lists
js/charts.js            box chart and the end-of-session flow animation
js/sfx.js, speech.js    sound effects and pronunciation
js/views/*.js           courses, home, session, summary, settings, word lists
js/data/words*.js       generated original vocabulary banks
js/data/starter-words.js everyday translations for the other language pairs
js/data/expanded-courses.js generated dictionary-backed additions
js/data/packs/*.js      generated ready-made lists and their index
tools/fa/*.txt          Farsi meanings: `word=meaning`, `word=-` drops a word
tools/topics.txt        IELTS topic words: `## Topic`, then `word=meaning|pos|level`
tools/packs/<id>/*.txt  ready-made list sources: `word=meaning`
tools/build_words.py    rebuilds js/data/words.js
tools/build_packs.py    rebuilds js/data/packs/
tools/build_multilingual.py rebuilds the expanded course data
tools/make_icons.py     renders the PNG icons
```

## Editing the word bank

The English bank is generated in this repository. The Italian, German, and French banks were imported from the sibling Leitner repositories. To update one of those banks, rebuild it with the sibling's `tools/build_words.py`, then copy its `js/data/words.js` here as `words-it.js`, `words-de.js`, or `words-fr.js`.

1. Edit the meanings in `tools/fa/*.txt`, or the topic words in `tools/topics.txt`.
2. Run `python tools/build_words.py`. The source lists (Oxford 5000, CMU dict, AVL, frequency list) download into `tools/.cache` on the first run.
3. Change `VERSION` in `sw.js` so installed copies pick up the new data.

Progress is keyed by the English word, so editing a meaning keeps its progress. Removing a word leaves its progress unused but harmless.

### Imported vocabulary sources

- Italian uses the Kelly list (Kilgarriff et al., *Language Resources and Evaluation* 48(2)), OpenSubtitles 2018 frequency data (CC BY-SA 4.0), Morph-it! 0.48 (LGPL), and Wiktionary via Kaikki.org (CC BY-SA). The sibling project records the Kelly list as available for research and education.
- German uses Goethe-Zertifikat vocabulary lists, corpus frequencies for B2, and Wiktionary IPA via ipa-dict.
- French uses FLELex (CENTAL/UCLouvain, CC BY-NC-SA 4.0), Lexique 3.83 (New & Pallier, CC BY-SA 4.0), and Wiktionary IPA via ipa-dict.

### Expanded course sources

- [WikDict's November 2026 SQLite release](https://download.wikdict.com/dictionaries/sqlite/2_2026-11/) supplies bilingual entries for English, Italian, German, and French. The data comes from Wiktionary contributors via DBnary and is available under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- [koreader-dicts](https://github.com/DanielGregorini/koreader-dicts) supplies the Persian–English and English–Persian Wiktionary extracts, generated from English Wiktionary via Wiktextract and Kaikki. The packages credit Wiktionary contributors and Princeton WordNet 3.0 and are distributed under CC BY-SA 4.0.
- [FrequencyWords](https://github.com/hermitdave/FrequencyWords/tree/master/content/2018) supplies the OpenSubtitles 2018 frequency lists, licensed under CC BY-SA 4.0.

To rebuild the additions, place the twelve `en`, `de`, `it`, and `fr` directed bilingual `.sqlite3` files, the `fa-en.zip` and `en-fa.zip` dictionaries, and the five `<language>_50k.txt` frequency files in `tools/.cache/multilingual/`. Run `python tools/build_multilingual.py`, then update the service worker version. The script prefers translations listed in both dictionary directions. Persian additions with other source languages use an English dictionary equivalent with part-of-speech and reverse-translation checks. The resulting study levels for entries outside the original banks are frequency bands.

## Editing the ready-made lists

1. Edit `tools/packs/<id>/*.txt`, or add a list to `PACKS` in `tools/build_packs.py`.
2. Run `python tools/build_packs.py`, and bump that list's `version` when its words change.
3. Change `VERSION` in `sw.js` so installed copies pick up the new list index. A list's words are fetched only when someone adds it, then kept in their browser.
