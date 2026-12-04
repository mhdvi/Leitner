// Pronunciation uses the browser's available voices for the word's language.

import { getState, settings } from './store.js';
import { LANGUAGES } from './languages.js';

const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
let voices = [];
let pending = null;
const listeners = new Set();

export const supported = !!synth;

function refresh() {
  voices = synth ? synth.getVoices() : [];
  listeners.forEach((fn) => fn(voices));
}

if (synth) {
  refresh();
  synth.addEventListener?.('voiceschanged', refresh);
  // Some browsers populate voices lazily and never fire the event.
  setTimeout(refresh, 400);
  setTimeout(refresh, 1500);
}

const normalizedLang = (lang) => lang.replaceAll('_', '-').toLowerCase();

export function voicesFor(language = getState().target) {
  return voices.filter((voice) => {
    const code = normalizedLang(voice.lang);
    if (language === 'fa') return voice.localService && (code === 'fa' || code === 'fa-ir');
    return code.split('-')[0] === language;
  });
}

export function onVoices(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const QUALITY = /(natural|neural|premium|enhanced|google|siri|samantha|daniel|aria|jenny|guy|libby|sonia|ryan|serena|karen|moira)/i;

function locale(language) {
  if (language === 'en' && settings().accent === 'uk') return 'en-GB';
  return LANGUAGES[language].locale;
}

export function canSpeak(language = getState().target) {
  return Boolean(synth && (language !== 'fa' || voicesFor('fa').length));
}

export function currentVoice(language = getState().target) {
  const s = settings();
  const available = voicesFor(language);
  if (language === getState().target && s.voice) {
    const v = available.find((v) => v.voiceURI === s.voice);
    if (v) return v;
  }
  const preferred = locale(language).toLowerCase();
  const pool = available.filter((v) => normalizedLang(v.lang) === preferred);
  const list = pool.length ? pool : available;
  return (
    list.find((v) => QUALITY.test(v.name) && v.localService) ||
    list.find((v) => QUALITY.test(v.name)) ||
    list.find((v) => v.default) ||
    list[0] ||
    null
  );
}

// Must be called inside a user gesture once so that later speech is allowed (iOS).
export function unlock() {
  if (!synth) return;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    synth.speak(u);
  } catch {}
}

export function stop() {
  pending?.(false);
  synth?.cancel();
}

// Speaks the text; resolves when finished (or after a safety timeout).
export function speak(text, { rate, language = getState().target } = {}) {
  return new Promise((resolve) => {
    if (!canSpeak(language)) return resolve(false);
    stop();
    const u = new SpeechSynthesisUtterance(text);
    const v = currentVoice(language);
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    } else {
      u.lang = locale(language);
    }
    u.rate = rate ?? settings().rate;
    u.pitch = 1;
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(start);
      if (pending === finish) pending = null;
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 5000);
    u.onend = () => finish(true);
    u.onerror = () => finish(false);
    // Chrome occasionally drops an utterance issued right after cancel().
    const start = setTimeout(() => synth.speak(u), 30);
    pending = finish;
  });
}
