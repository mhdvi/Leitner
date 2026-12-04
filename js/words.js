// Word bank access, the user's imported lists, and multiple-choice distractor selection.

import RAW from './data/words.js';
import ITALIAN from './data/words-it.js';
import GERMAN from './data/words-de.js';
import FRENCH from './data/words-fr.js';
import STARTER_WORDS from './data/starter-words.js';
import EXPANDED_COURSES from './data/expanded-courses.js';
import { getState } from './store.js';
import { LANGUAGE_CODES, courseId, hasOriginalBank } from './languages.js';
import { tr } from './i18n.js';

export const LEVELS = ['a1', 'a2', 'b1', 'b2', 'c1', 'ac'];
export const LEVEL_NAMES = {
  a1: 'Beginner',
  a2: 'Elementary',
  b1: 'Intermediate',
  b2: 'Upper-intermediate',
  c1: 'Advanced',
  ac: 'Academic',
};
export const LEVEL_TAGS = { a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2', c1: 'C1', ac: 'Academic' };

const POS_NAMES = {
  n: 'noun', v: 'verb', adj: 'adjective', adv: 'adverb', prep: 'preposition',
  conj: 'conjunction', excl: 'exclamation', pron: 'pronoun', det: 'determiner', num: 'number',
};
const POS_NAMES_FA = {
  n: 'اسم', v: 'فعل', adj: 'صفت', adv: 'قید', prep: 'حرف اضافه',
  conj: 'حرف ربط', excl: 'حرف ندا', pron: 'ضمیر', det: 'تعیین‌کننده', num: 'عدد',
};
const TOPIC_NAMES_FA = {
  Environment: 'محیط زیست', Education: 'آموزش', Health: 'سلامت', Technology: 'فناوری',
  'Crime and law': 'جرم و قانون', 'Work and business': 'کار و کسب‌وکار', 'Media and advertising': 'رسانه و تبلیغات',
  'Travel and tourism': 'سفر و گردشگری', 'Cities and housing': 'شهرها و مسکن', 'Government and society': 'دولت و جامعه',
  'Science and research': 'علم و پژوهش', 'Culture and arts': 'فرهنگ و هنر',
};

// The built-in bank. A built-in word's card key is the word itself.
const english = RAW.map(([w, meaning, us, uk, pos, lvl, topic], i) => ({
  id: i,
  key: w,
  w,
  meaning,
  us,
  uk: uk || us,
  pos: pos ? pos.split('/') : [],
  lvl,
  topic, // IELTS topic, e.g. "Environment" ('' for most words)
  senses: senses(meaning),
}));

const articles = {
  it: /^(?:(?:un|uno|una|il|lo|la|i|gli|le|un\/una|uno\/una) |(?:un|l|un\/un)['’])/i,
  de: /^(?:der|die|das) /i,
  fr: /^(?:(?:un|une|le|la|les) |l['’])/i,
};
const genders = { der: 'm', die: 'f', das: 'n', uno: 'm', una: 'f', il: 'm', la: 'f', un: 'm', une: 'f', le: 'm', "un'": 'f' };

function wordForm(w, language) {
  const article = articles[language] ? w.match(articles[language])?.[0] || '' : '';
  let say = w;
  if (language === 'it') say = w.replace(/^(un|uno)\/(una |un')/, '$1 ').replace(' … ', ', ');
  if (language === 'fa') say = w.replace(/\s+\([^)]*\)$/, '');
  return { article, lemma: w.slice(article.length), say };
}

const banks = { en: english, it: ITALIAN, de: GERMAN, fr: FRENCH };
for (const code of ['it', 'de', 'fr']) {
  banks[code] = banks[code].map(([w, meaning, ipa, pos, lvl, extra, gender], id) => {
    const form = wordForm(w, code);
    return {
      id, key: w, w, meaning, us: ipa, uk: ipa, lvl, extra, ...form,
      pos: pos ? pos.split('/') : [],
      gender: gender || (code === 'de' ? genders[form.article.trim().toLowerCase()] : ''),
      senses: senses(meaning),
    };
  });
}

const emptyBank = [];
const COURSE_SIZE = 6000;
const courseBanks = new Map();
const glossIndexes = new Map();
const lemmaIndexes = new Map();
const simpleGloss = /^[\p{Script=Arabic}\u200c]+(?: [\p{Script=Arabic}\u200c]+){0,2}$/u;
const matchedPartsOfSpeech = new Set(['n', 'v', 'adj', 'adv', 'num']);

function persianGloss(meaning) {
  return meaning.trim().normalize('NFC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ');
}

function glossIndex(language) {
  if (!glossIndexes.has(language)) {
    const matches = new Map();
    const glossCounts = new Map();
    for (const word of banks[language]) {
      const glosses = new Set(word.meaning.split(/[،,؛;]/).map((part) => persianGloss(part.replace(/\(.*?\)/g, ''))));
      for (const gloss of glosses) {
        if (simpleGloss.test(gloss)) glossCounts.set(gloss, (glossCounts.get(gloss) || 0) + 1);
      }
      const gloss = persianGloss(word.meaning);
      if (word.pos.length !== 1 || !matchedPartsOfSpeech.has(word.pos[0]) || !simpleGloss.test(gloss)) continue;
      matches.set(gloss, word);
    }
    // A whole gloss is still ambiguous if another word lists it as one of several meanings.
    for (const gloss of matches.keys()) if (glossCounts.get(gloss) !== 1) matches.delete(gloss);
    glossIndexes.set(language, matches);
  }
  return glossIndexes.get(language);
}

const normalizedLemma = (text) => text.toLowerCase().normalize('NFC').replaceAll('’', "'").replace(/^to /, '');

function originalWord(text, pos, language) {
  if (language === 'fa') return null;
  if (!lemmaIndexes.has(language)) {
    const index = new Map();
    for (const word of banks[language]) {
      for (const part of word.pos) {
        const key = `${part}:${normalizedLemma(word.lemma || word.w)}`;
        if (!index.has(key)) index.set(key, word);
      }
    }
    lemmaIndexes.set(language, index);
  }
  return lemmaIndexes.get(language).get(`${pos}:${normalizedLemma(wordForm(text, language).lemma)}`);
}

function makeCourseBank(source, target) {
  const words = [];
  const seen = new Set();
  const expanded = EXPANDED_COURSES[courseId(source, target)] || [];
  const dictionary = new Map(expanded.map((entry) => [normalizedLemma(wordForm(entry[0], target).lemma), entry]));
  function add({ w, key = w, meaning, level, pos, original, ipa = '' }) {
    const form = wordForm(w, target);
    const lemma = normalizedLemma(form.lemma);
    if (seen.has(lemma)) return;
    seen.add(lemma);
    seen.add(normalizedLemma(key));
    words.push({
      ...form, id: words.length, key, w, meaning, lvl: level, pos: [pos],
      us: original?.us || ipa, uk: original?.uk || ipa, extra: original?.extra,
      gender: original?.gender || (pos === 'n' ? genders[form.article.trim().toLowerCase()] : ''),
      senses: senses(meaning),
    });
  }

  const sourceColumn = LANGUAGE_CODES.indexOf(source);
  const targetColumn = LANGUAGE_CODES.indexOf(target);
  const qualified = new Set();
  for (const [level, pos, ...terms] of STARTER_WORDS) {
    const targetWord = terms[targetColumn];
    const original = originalWord(targetWord, pos, target);
    const key = target === 'fa' ? terms[LANGUAGE_CODES.length] : undefined;
    add({ w: original?.w || targetWord, key, meaning: terms[sourceColumn], level, pos, original });
    if (target === 'fa' && targetWord.includes(' (')) qualified.add(targetWord.split(' (')[0]);
  }

  const sourceGlosses = glossIndex(source);
  if (target === 'fa') {
    for (const [gloss, word] of sourceGlosses) {
      add({ w: gloss, meaning: word.w, level: word.lvl === 'ac' ? 'c1' : word.lvl, pos: word.pos[0] });
    }
  } else {
    for (const [gloss, original] of glossIndex(target)) {
      const equivalent = sourceGlosses.get(gloss);
      const pos = original.pos[0];
      if (equivalent?.pos[0] !== pos) continue;
      const checked = dictionary.get(normalizedLemma(original.lemma || original.w));
      const meaning = checked?.[3] === pos ? checked[1] : equivalent.w;
      add({ w: original.w, meaning, level: original.lvl, pos, original });
    }
  }
  for (const [w, meaning, level, pos, ipa] of expanded) {
    if (words.length >= COURSE_SIZE) break;
    if (qualified.has(w)) continue;
    const original = originalWord(w, pos, target);
    add({ w: original?.w || w, meaning, level, pos, original, ipa });
  }
  return words;
}

export function bankWords({ source, target } = getState()) {
  const id = courseId(source, target);
  if (!id) return emptyBank;
  if (hasOriginalBank(source, target)) return banks[target];
  if (!courseBanks.has(id)) courseBanks.set(id, makeCourseBank(source, target));
  return courseBanks.get(id);
}

const levelCache = new WeakMap();
export function courseLevels(course = getState()) {
  const bank = bankWords(course);
  if (!levelCache.has(bank)) {
    const available = new Set(bank.map((word) => word.lvl));
    levelCache.set(bank, LEVELS.filter((level) => available.has(level)));
  }
  return levelCache.get(bank);
}

export function posLabel(word) {
  return word.pos.map((p) => tr(POS_NAMES[p] || p, POS_NAMES_FA[p] || p)).join(' · ');
}

export function topicLabel(word) {
  return tr(word.topic, TOPIC_NAMES_FA[word.topic] || word.topic);
}

// Individual meanings of a Farsi gloss, without parenthetical notes.
function senses(meaning) {
  return meaning
    .split(/[،,]/)
    .map((s) => s.replace(/\(.*?\)/g, '').trim().toLowerCase().normalize('NFC'))
    .filter(Boolean);
}

// ---- Imported lists -----------------------------------------------------------
// A list word's card key is "<list id>:<word>", so its progress never mixes with the bank's.

function listWord(list, [w, meaning, ipa = ''], i, language) {
  const form = wordForm(w, language);
  return {
    id: `${list.id}:${i}`,
    key: `${list.id}:${w}`,
    w,
    meaning,
    ...form,
    gender: genders[form.article.trim().toLowerCase()] || '',
    us: ipa,
    uk: ipa,
    pos: [],
    lvl: 'custom',
    list: list.id,
    listName: list.name,
    listPack: list.pack,
    senses: senses(meaning),
  };
}

const activeCache = new WeakMap();

// Words currently being studied: enabled lists first, then the bank if it is enabled.
// A bank word that also appears in an enabled list is studied from the list only.
export function activeWords(course = getState()) {
  const { settings, lists } = course;
  const sig = `${settings.bank}|${lists.map((l) => `${l.id}:${l.enabled}:${l.words.length}:${l.name}:${l.packVersion || 0}`).join(',')}`;
  const saved = activeCache.get(course);
  if (saved?.sig === sig) return saved.words;
  const custom = [];
  for (const list of lists) if (list.enabled) list.words.forEach((entry, i) => custom.push(listWord(list, entry, i, course.target)));
  const inLists = new Set(custom.map(lemmaKey));
  const bank = settings.bank ? bankWords(course).filter((w) => !inLists.has(lemmaKey(w))) : emptyBank;
  const words = { all: [...custom, ...bank], custom, bank };
  activeCache.set(course, { sig, words });
  return words;
}

const lemmaKey = (word) => normalizedLemma(word.lemma || word.w);

// ---- Distractors ------------------------------------------------------------
// "Close" wrong answers make the quiz test real knowledge:
//   * look-alike words (adapt / adopt / adept) — their meanings are what a shaky
//     memory of the word would confuse it with;
//   * words with the same part of speech and level — so the Farsi options share
//     the same grammatical shape and can't be ruled out by form alone.
// Options always draw on the whole bank too, so even a 10-word list gets real choices.

function groupWords(words, keyOf) {
  const groups = new Map();
  for (const word of words) {
    const key = keyOf(word);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(word);
  }
  return groups;
}

const bankGroups = new WeakMap();
function groupsFor(words) {
  if (!bankGroups.has(words)) bankGroups.set(words, {
    byPos: groupWords(words, (word) => word.pos[0]),
    byTopic: groupWords(words, (word) => word.topic),
  });
  return bankGroups.get(words);
}

function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

function lookalikes(target, pool) {
  const t = target.w.toLowerCase();
  const max = t.length <= 4 ? 1 : t.length <= 7 ? 2 : 3;
  const found = [];
  for (const w of pool) {
    if (w === target) continue;
    const s = w.w.toLowerCase();
    if (s[0] !== t[0] && s.slice(-3) !== t.slice(-3)) continue;
    const d = editDistance(t, s, max);
    if (d <= max) found.push({ w, d });
  }
  found.sort((a, b) => a.d - b.d || Math.random() - 0.5);
  return found.slice(0, 6).map((x) => x.w);
}

function sample(arr, n) {
  const a = [...arr];
  const out = [];
  while (a.length && out.length < n) out.push(a.splice(Math.floor(Math.random() * a.length), 1)[0]);
  return out;
}

export function distractors(target, count = 4) {
  const { custom } = activeWords();
  const words = bankWords();
  const groups = groupsFor(words);
  const pool = [...custom, ...words];
  // A list word is tested against words of the same list first (a phrasal verb against other
  // phrasal verbs, a GRE word against other GRE words), and an IELTS topic word against words
  // of the same topic, when there are enough of them.
  const sameList = target.list ? custom.filter((w) => w.list === target.list) : groups.byTopic.get(target.topic) || [];
  const self = lemmaKey(target);
  const taken = new Set(target.senses);
  const chosen = [];
  const accept = (w) => {
    if (chosen.length >= count || w === target || chosen.includes(w)) return;
    if (lemmaKey(w) === self || w.meaning.toLowerCase() === target.meaning.toLowerCase()) return;
    if (w.senses.some((s) => taken.has(s))) return; // would be a second correct answer
    chosen.push(w);
    w.senses.forEach((s) => taken.add(s));
  };

  sample(lookalikes(target, pool), 2).forEach(accept);

  // List words have no part of speech, so they draw from the whole bank.
  const samePos = target.lvl === 'custom' ? words : groups.byPos.get(target.pos[0]) || words;
  const li = LEVELS.indexOf(target.lvl);
  const near = li < 0 ? samePos : samePos.filter((w) => Math.abs(LEVELS.indexOf(w.lvl) - li) <= 1);
  for (const p of [sameList.length >= 12 ? sameList : [], near, samePos, pool]) {
    for (const w of sample(p, 40)) accept(w);
    if (chosen.length >= count) break;
  }
  return chosen;
}

export function buildQuestion(word) {
  const options = [word, ...distractors(word)];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return { word, options, answer: options.indexOf(word) };
}
