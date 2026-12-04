// The app language control: a button that opens a sheet on phones and a dialog on wider screens.

import { h, icon, toast } from './ui.js';
import { interfaceLanguage } from './store.js';
import { LANGUAGES, languageAttrs } from './languages.js';
import { changeLanguage, languageName, tr } from './i18n.js';

const ORDER = ['en', 'fa', 'it', 'de', 'fr'];

function layoutTop(element) {
  // Offsets follow the layout while the view's entrance animation moves the visuals.
  let top = 0;
  for (let node = element; node; node = node.offsetParent) top += node.offsetTop;
  return top;
}

export function languagePicker(onChange) {
  const current = interfaceLanguage();
  const title = tr('App language', 'زبان برنامه');
  const trigger = h('button.language-trigger', {
    type: 'button', 'aria-haspopup': 'dialog',
    'aria-label': `${title}: ${LANGUAGES[current].native}`,
    onclick: () => openSheet(title, current, select),
  }, icon('globe'), h('span', languageAttrs(current), LANGUAGES[current].native), icon('chevronDown', 'icon chevron'));
  return trigger;

  // Redraws the view in the new language, keeping the button where it was on screen.
  function select(language, fromKeyboard) {
    const top = layoutTop(trigger) - window.scrollY;
    if (!changeLanguage(language)) {
      toast(tr('Could not save the language preference.', 'زبان برنامه ذخیره نشد.'), 'bad');
      return;
    }
    onChange();
    const next = document.querySelector('.view:not(.leaving) .language-trigger');
    if (!next) return;
    window.scrollTo(0, layoutTop(next) - top);
    if (fromKeyboard) next.focus({ preventScroll: true });
  }
}

function openSheet(title, current, select) {
  const close = () => {
    window.removeEventListener('hashchange', close);
    if (!sheet.open) return;
    sheet.close();
    sheet.remove();
  };
  const options = ORDER.map((code) => {
    const selected = code === current;
    const translated = languageName(code, LANGUAGES[code].name);
    return h('li', h('button.language-option', {
      type: 'button', 'aria-current': selected && 'true', autofocus: selected,
      onclick: (event) => {
        close();
        if (!selected) select(code, event.detail === 0);
      },
    },
    h('span.language-option-text',
      h('span.language-native', languageAttrs(code), LANGUAGES[code].native),
      translated !== LANGUAGES[code].native && h('span.language-translated', translated)),
    selected && icon('check')));
  });
  const sheet = h('dialog.language-sheet', {
    'aria-labelledby': 'language-sheet-title',
    oncancel: (event) => { event.preventDefault(); close(); },
    // The panel covers the whole dialog box, so a click on the dialog itself is on the backdrop.
    onclick: (event) => { if (event.target === sheet) close(); },
  },
  h('div.language-panel',
    h('div.language-sheet-head',
      h('h2#language-sheet-title', title),
      h('button.icon-btn', { type: 'button', 'aria-label': tr('Close', 'بستن'), onclick: close }, icon('close'))),
    h('ul.language-options', options)));
  window.addEventListener('hashchange', close);
  document.body.append(sheet);
  sheet.showModal();
}
