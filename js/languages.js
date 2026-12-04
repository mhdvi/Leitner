export const LANGUAGES = {
  fa: { name: 'Persian', native: 'فارسی', locale: 'fa-IR', dir: 'rtl', sample: 'سلام' },
  en: { name: 'English', native: 'English', locale: 'en-US', dir: 'ltr', sample: 'Hello' },
  it: { name: 'Italian', native: 'Italiano', locale: 'it-IT', dir: 'ltr', sample: 'Ciao' },
  de: { name: 'German', native: 'Deutsch', locale: 'de-DE', dir: 'ltr', sample: 'Hallo' },
  fr: { name: 'French', native: 'Français', locale: 'fr-FR', dir: 'ltr', sample: 'Bonjour' },
};

export const LANGUAGE_CODES = Object.keys(LANGUAGES);

export function languageAttrs(code) {
  return { lang: code, dir: LANGUAGES[code].dir };
}

export function courseId(source, target) {
  if (source === target || !LANGUAGE_CODES.includes(source) || !LANGUAGE_CODES.includes(target)) return null;
  return `${source}-${target}`;
}

export function hasOriginalBank(source, target) {
  return source === 'fa' && ['en', 'it', 'de', 'fr'].includes(target);
}
