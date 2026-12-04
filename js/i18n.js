import { interfaceLanguage, setInterfaceLanguage } from './store.js';
import { LANGUAGES } from './languages.js';
import translations from './data/ui-translations.js';

const translationIndex = { it: 0, de: 1, fr: 2 };

export function tr(english, persian, values) {
  const language = interfaceLanguage();
  const translated = Object.hasOwn(translations, english) ? translations[english][translationIndex[language]] : undefined;
  const message = (language === 'fa' ? persian : translated) ?? english;
  return values ? message.replace(/\{(\w+)\}/g, (token, key) => Object.hasOwn(values, key) ? values[key] : token) : message;
}

export const interfaceLocale = () => LANGUAGES[interfaceLanguage()].locale;

const persianNames = { fa: 'فارسی', en: 'انگلیسی', it: 'ایتالیایی', de: 'آلمانی', fr: 'فرانسوی' };

export function languageName(code, english) {
  return tr(english, persianNames[code]);
}

export function applyLanguage() {
  const language = interfaceLanguage();
  document.documentElement.lang = language;
  document.documentElement.dir = LANGUAGES[language].dir;
  document.title = tr('Leitner Words', 'لایتنر');
}

export function changeLanguage(language) {
  if (!setInterfaceLanguage(language)) return false;
  applyLanguage();
  return true;
}
