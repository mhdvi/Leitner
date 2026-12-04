// Each ordered language pair has its own progress and word lists.
import { courseId, hasOriginalBank, LANGUAGE_CODES } from './languages.js';

const APP_ID = 'leitner-words';
const VERSION = 3;
const PREFERENCES = 'leitner:preferences';
// A marker prevents the legacy single-course backups from recreating a removed course.
const REMOVED = 'removed';
const LEGACY_COURSES = {
  'leitner-words': ['leitner:v1', 'fa', 'en'],
  'leitner-italiano': ['leitner-it:v1', 'fa', 'it'],
  'leitner-deutsch': ['leitner-de:v1', 'fa', 'de'],
  'leitner-francais': ['leitner-fr:v1', 'fa', 'fr'],
};
const courseKey = (id) => `leitner:course:${id}`;

export const DEFAULT_SETTINGS = {
  daily: 20,          // questions per daily session
  level: 'b1',        // CEFR level new words start from
  timer: 10,          // seconds per question
  accent: 'us',       // 'us' | 'uk' — voice and phonetics
  voice: '',          // voiceURI of the preferred speech voice ('' = auto)
  rate: 0.9,          // speech rate
  autoSpeak: true,    // pronounce each word when its card appears
  sfx: true,          // sound effects
  volume: 0.7,        // sound effect volume 0..1
  theme: 'auto',      // 'auto' | 'light' | 'dark'
  bank: true,         // study the built-in word bank (users may study only their own lists)
};

function fresh(source = 'fa', target = 'en') {
  return {
    app: APP_ID,
    version: VERSION,
    source,
    target,
    createdAt: new Date().toISOString(),
    settings: { ...DEFAULT_SETTINGS, level: source === 'fa' && target === 'en' ? 'b1' : 'a1' },
    cards: Object.create(null), // card key -> { b, d, n, c, w, t }
                   // built-in words use the word itself as key; list words use "<list id>:<word>"
    lists: [],     // imported word lists: { id, name, enabled, created, words: [[word, meaning, ipa], ...] }
    days: {},      // 'YYYY-MM-DD' -> { q: answered, c: correct, goal: daily goal reached }
    sessions: [],  // recent session summaries, newest last
  };
}

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch (e) {
    console.warn('Could not read saved progress', e);
  }
  return null;
}

function normalize(s, source, target) {
  const base = fresh(source, target);
  const gainingBuiltInWords = s.version < 3 && !hasOriginalBank(source, target);
  return {
    ...base,
    ...s,
    app: APP_ID,
    version: VERSION,
    source,
    target,
    settings: { ...base.settings, ...s.settings, bank: gainingBuiltInWords || s.settings?.bank !== false },
    createdAt: typeof s.createdAt === 'string' ? s.createdAt : base.createdAt,
    openedAt: typeof s.openedAt === 'string' ? s.openedAt : '',
    cards: Object.assign(base.cards, s.cards),
    lists: Array.isArray(s.lists) ? s.lists.filter(validList) : [],
    days: s.days || {},
    sessions: Array.isArray(s.sessions) ? s.sessions : [],
  };
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    console.error('Could not save progress', e);
    return false;
  }
}

const preferences = { ...read(PREFERENCES) };
const legacyEnglish = read(LEGACY_COURSES[APP_ID][0]);
export const legacyEnglishUser = legacyEnglish?.app === APP_ID;
const migrated = new Map();
for (const [app, [key, source, target]] of Object.entries(LEGACY_COURSES)) {
  const id = courseId(source, target);
  if (read(courseKey(id))) continue;
  const old = app === APP_ID ? legacyEnglish : read(key);
  if (old?.app !== app) continue;
  const course = normalize(old, source, target);
  if (app === APP_ID && !preferences.lastCourse) course.openedAt = new Date().toISOString();
  migrated.set(id, course);
  write(courseKey(id), course);
  preferences.lastCourse ||= id;
  preferences.language ??= app === APP_ID || old.settings?.ui === 'en' ? 'en' : 'fa';
}
if (migrated.size) write(PREFERENCES, preferences);

function readCourse(source, target) {
  const id = courseId(source, target);
  const course = read(courseKey(id)) || migrated.get(id);
  return course && typeof course === 'object' ? normalize(course, source, target) : null;
}

export function savedCourses() {
  return LANGUAGE_CODES.flatMap((source) => LANGUAGE_CODES
    .filter((target) => target !== source)
    .map((target) => readCourse(source, target))
    .filter(Boolean))
    .sort((a, b) => (b.openedAt || b.createdAt).localeCompare(a.openedAt || a.createdAt));
}

const selected = typeof preferences.lastCourse === 'string' ? preferences.lastCourse.split('-') : [];
let state = courseId(...selected) ? readCourse(...selected) : null;
if (!state && legacyEnglishUser) state = readCourse('fa', 'en');
state ||= savedCourses()[0] || null;
const defaultState = fresh();

export function activeCourse() {
  return state;
}

export function openCourse(source, target) {
  const id = courseId(source, target);
  if (!id) return false;
  const course = readCourse(source, target) || fresh(source, target);
  course.openedAt = new Date().toISOString();
  if (!write(courseKey(id), course)) return false;
  selectCourse(course);
  return true;
}

function selectCourse(course) {
  state = course;
  if (course) preferences.lastCourse = courseId(course.source, course.target);
  else delete preferences.lastCourse;
  write(PREFERENCES, preferences);
}

export function removeCourse(source, target) {
  const id = courseId(source, target);
  if (!id || !write(courseKey(id), REMOVED)) return false;
  migrated.delete(id);
  if (state?.source === source && state.target === target) selectCourse(savedCourses()[0] || null);
  return true;
}

// The device's first supported language, used until the user chooses one.
function deviceLanguage() {
  const preferred = navigator.languages?.length ? navigator.languages : [navigator.language];
  return preferred.map((tag) => String(tag).slice(0, 2).toLowerCase())
    .find((code) => LANGUAGE_CODES.includes(code));
}

export function interfaceLanguage() {
  return LANGUAGE_CODES.includes(preferences.language) ? preferences.language : deviceLanguage() || 'en';
}

export function setInterfaceLanguage(language) {
  if (!LANGUAGE_CODES.includes(language)) return false;
  const next = { ...preferences, language };
  if (!write(PREFERENCES, next)) return false;
  Object.assign(preferences, next);
  return true;
}

export function getState() {
  return state || defaultState;
}

export function save() {
  return Boolean(state && writeCourseChanges(state));
}

function writeCourseChanges(course) {
  const key = courseKey(courseId(course.source, course.target));
  const saved = read(key);
  // Another tab may have removed or since recreated this course.
  if (saved === REMOVED || (saved?.createdAt && saved.createdAt !== course.createdAt)) return false;
  return write(key, course);
}

export function settings() {
  return getState().settings;
}

export function updateSettings(patch) {
  const previous = state.settings;
  state.settings = { ...state.settings, ...patch };
  if (save()) return true;
  state.settings = previous;
  return false;
}

export function resetProgress() {
  const next = { ...state, cards: Object.create(null), days: {}, sessions: [] };
  if (!writeCourseChanges(next)) return false;
  state = next;
  return true;
}

// ---- Word lists -------------------------------------------------------------

function validList(l) {
  return l && typeof l.id === 'string' && typeof l.name === 'string' && Array.isArray(l.words) &&
    l.words.every((row) => Array.isArray(row) && typeof row[0] === 'string' && typeof row[1] === 'string' &&
      (row[2] === undefined || typeof row[2] === 'string'));
}

export function lists() {
  return state.lists;
}

// Returns false (and changes nothing) if the browser has no room left to save it.
// `extra` marks ready-made lists: { pack: 'gre', packVersion: 1 }.
export function addList(name, words, extra = {}) {
  const list = {
    id: 'l' + (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`),
    name,
    enabled: true,
    created: new Date().toISOString(),
    words,
    ...extra,
  };
  state.lists.push(list);
  if (save()) return list;
  state.lists.pop();
  return null;
}

export function setListEnabled(id, enabled) {
  const list = state.lists.find((l) => l.id === id);
  if (!list) return false;
  const previous = list.enabled;
  list.enabled = enabled;
  if (save()) return true;
  list.enabled = previous;
  return false;
}

// Removes the list and every card that came from it.
export function removeList(id, restoreBank = false) {
  const next = {
    ...state,
    lists: state.lists.filter((l) => l.id !== id),
    settings: { ...state.settings, bank: restoreBank || state.settings.bank },
    cards: Object.assign(Object.create(null), state.cards),
  };
  for (const key of Object.keys(next.cards)) if (key.startsWith(id + ':')) delete next.cards[key];
  if (!writeCourseChanges(next)) return false;
  Object.assign(state, next);
  return true;
}

// ---- Days -------------------------------------------------------------------

// Local calendar day as an integer, so "due tomorrow" follows the user's midnight.
export function today() {
  const d = new Date();
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
}

export function dayKey(day = today()) {
  return new Date(day * 864e5).toISOString().slice(0, 10);
}

export function dayStats(day = today()) {
  return state.days[dayKey(day)] || { q: 0, c: 0, goal: false };
}

export function recordAnswer(correct) {
  const k = dayKey();
  const d = state.days[k] || { q: 0, c: 0, goal: false };
  d.q += 1;
  if (correct) d.c += 1;
  state.days[k] = d;
}

export function markGoal() {
  const k = dayKey();
  state.days[k] = { ...(state.days[k] || { q: 0, c: 0 }), goal: true };
}

// Consecutive days (ending today, or yesterday if today isn't done yet) with the goal reached.
export function streak() {
  let day = today();
  if (!dayStats(day).goal) day -= 1;
  let n = 0;
  while (dayStats(day).goal) {
    n += 1;
    day -= 1;
  }
  return n;
}

export function addSession(summary) {
  state.sessions.push(summary);
  if (state.sessions.length > 120) state.sessions.splice(0, state.sessions.length - 120);
}

// ---- Export / import ----------------------------------------------------------

export function exportData() {
  return JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 1);
}

export function readBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  const legacy = data && Object.hasOwn(LEGACY_COURSES, data.app) ? LEGACY_COURSES[data.app] : null;
  if (!data || (!legacy && data.app !== APP_ID) || !data.cards || typeof data.cards !== 'object' || Array.isArray(data.cards)) {
    throw new Error('This file is not a Leitner Words backup.');
  }
  if (data.version > VERSION) {
    throw new Error('This backup was made by a newer version of the app.');
  }
  for (const [word, c] of Object.entries(data.cards)) {
    if (!c || !(c.b >= 1 && c.b <= 5) || typeof c.d !== 'number') {
      throw new Error('The backup has an invalid entry for “{word}”.', { cause: { word } });
    }
  }
  const [source, target] = data.app === APP_ID && data.version >= 2 ? [data.source, data.target] : legacy.slice(1);
  if (!courseId(source, target)) throw new Error('This backup has an invalid language pair.');
  delete data.exportedAt;
  return normalize(data, source, target);
}

export function importData(course) {
  const id = courseId(course.source, course.target);
  const next = { ...course, openedAt: new Date().toISOString() };
  if (!write(courseKey(id), next)) throw new Error('The browser could not save this backup.');
  selectCourse(next);
}

export function storageBytes() {
  try {
    return (localStorage.getItem(courseKey(courseId(state.source, state.target))) || '').length * 2;
  } catch {
    return 0;
  }
}

// Ask the browser not to evict our data under storage pressure.
export async function requestPersistence() {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) || false;
  } catch {
    return false;
  }
}
