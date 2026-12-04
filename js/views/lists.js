// Settings section for the user's own word lists: add (paste or file), switch on/off, export, delete.

import { h, icon, fmt, wordCount, toast, confirmDialog } from '../ui.js';
import { getState, settings, updateSettings, lists, addList, setListEnabled, removeList } from '../store.js';
import { bankWords } from '../words.js';
import { parseList, readTextFile, toCSV, templateCSV, downloadText, MAX_WORDS } from '../wordlists.js';
import PACKS from '../data/packs/index.js';
import { sfx } from '../sfx.js';
import { shuffle } from '../leitner.js';
import { LANGUAGES } from '../languages.js';
import { languageName, tr } from '../i18n.js';

const listTitle = (list) => list.pack ? tr(list.name, list.name) : list.name;

function addedMessage(name, count) {
  return tr('Added “{name}” · {words}', '«{name}» اضافه شد · {words}', { name, words: wordCount(count) });
}

// `row` and `toggle` are the settings view's own controls, so the section matches the page.
export function listsSection({ row, toggle }) {
  const course = getState();
  const bank = bankWords(course);
  const { source, target } = course;
  const el = h('section.card.settings-group#word-lists');
  let dismissImport;

  function started(list) {
    const cards = getState().cards;
    return list.words.filter(([w]) => cards[`${list.id}:${w}`]).length;
  }

  // At least one source has to stay on, or there would be nothing to study.
  function enabledCount() {
    return (settings().bank && bank.length ? 1 : 0) + lists().filter((l) => l.enabled).length;
  }

  function sourceToggle(on, onChange, label) {
    const sw = toggle(on, (v) => {
      if (!v && enabledCount() <= 1) {
        sw.setAttribute('aria-checked', 'true');
        toast(tr('Keep at least one word list switched on', 'دست‌کم یک فهرست واژه را فعال نگه دارید.'));
        return;
      }
      if (onChange(v) === false) toast(tr('Could not save the change.', 'تغییر ذخیره نشد.'), 'bad');
      render();
    }, label);
    return sw;
  }

  function render() {
    const rows = [
      bank.length > 0 && row(
        tr('Built-in words', 'واژه‌های آماده'),
        wordCount(bank.length),
        sourceToggle(settings().bank, (v) => updateSettings({ bank: v }), tr('Built-in words', 'واژه‌های آماده')),
      ),
      ...lists().map((list) => {
        const name = listTitle(list);
        const count = tr('{words} · {started} started', '{words} · {started} واژه با سابقه',
          { words: wordCount(list.words.length), started: fmt(started(list)) });
        return row(
          name,
          list.enabled ? count : `${count} · ${tr('paused', 'غیرفعال')}`,
          h(
            'div.list-controls',
            h('button.icon-btn.sm', { 'aria-label': tr('Export {name}', 'خروجی {name}', { name }), title: tr('Export as CSV', 'خروجی CSV'), onclick: () => exportList(list) }, icon('download')),
            h('button.icon-btn.sm.danger-text', { 'aria-label': tr('Delete {name}', 'حذف {name}', { name }), title: tr('Delete list', 'حذف فهرست'), onclick: () => deleteList(list) }, icon('trash')),
            sourceToggle(list.enabled, (v) => setListEnabled(list.id, v), tr('Study {name}', 'مطالعهٔ {name}', { name })),
          ),
        );
      }),
    ];
    const available = source === 'fa' && target === 'en' ? PACKS.filter((p) => !lists().some((l) => l.pack === p.id)) : [];
    // h() skips false children, replaceChildren() doesn't, so build the section through h().
    el.replaceChildren(
      ...h('div', h('h2', tr('Word lists', 'فهرست واژه‌ها')),
      h(
        'p.group-note',
        icon('layers'),
        h('span', tr('New cards come from your enabled lists first. Paused lists keep their progress.', 'کارت‌های جدید ابتدا از فهرست‌های فعال انتخاب می‌شوند. با غیرفعال کردن یک فهرست، پیشرفت آن حفظ می‌شود.')),
      ),
      ...rows,
      available.length > 0 &&
        h(
          'div.available',
          h('h3', tr('Ready-made lists', 'فهرست‌های آماده')),
          available.map((pack) =>
            row(
              tr(pack.name, pack.name),
              `${wordCount(pack.count)} · ${tr(pack.description, pack.description)}`,
              h('button.btn.ghost.add-pack', { onclick: (e) => addPack(pack, e.currentTarget) }, tr('+ Add', '+ افزودن')),
            ),
          ),
        ),
      h(
        'div.list-actions',
        h('button.btn.primary.add-list', { onclick: () => { dismissImport = openAddDialog(render); } }, icon('upload'), tr('Add a word list', 'افزودن فهرست واژه')),
        h('button.btn.ghost', { onclick: () => downloadText(templateCSV(source, target), 'word-list-template.csv') }, icon('download'), tr('Template', 'الگو')),
      ),
      ).childNodes,
    );
  }

  async function addPack(pack, button) {
    button.disabled = true;
    button.textContent = tr('Adding…', 'در حال افزودن…');
    try {
      const { default: data } = await import(`../data/packs/${pack.id}.js`);
      if (getState() !== course || !el.isConnected || el.closest('[inert]')) return;
      // Ready-made lists are stored in random order, so new cards don't march through the alphabet.
      const list = addList(pack.name, shuffle(data.words), { pack: pack.id, packVersion: data.version });
      if (!list) throw new Error('storage');
      sfx.correct();
      toast(addedMessage(tr(pack.name, pack.name), data.words.length), 'good');
      render();
    } catch (e) {
      button.disabled = false;
      button.textContent = tr('+ Add', '+ افزودن');
      toast(e.message === 'storage'
        ? tr('Not enough browser storage for this list.', 'فضای ذخیرهٔ مرورگر کافی نیست.')
        : tr('Could not load the list. Check your connection.', 'فهرست بارگیری نشد. اتصال اینترنت را بررسی کنید.'), 'bad');
    }
  }

  function exportList(list) {
    sfx.tap();
    downloadText(toCSV(list.words), `${list.name.replace(/[\\/:*?"<>|]+/g, '-')}.csv`);
  }

  async function deleteList(list) {
    const n = started(list);
    const ok = await confirmDialog({
      title: tr('Delete “{name}”?', '«{name}» حذف شود؟', { name: listTitle(list) }),
      body: tr(n ? 'Its {words} and the progress on {count} of them will be removed.' : 'Its {words} will be removed.',
        '{words}ی این فهرست و پیشرفت مربوط به آن‌ها حذف می‌شود.', { words: wordCount(list.words.length), count: fmt(n) }),
      confirm: tr('Delete', 'حذف'), cancel: tr('Cancel', 'لغو'),
      danger: true,
    });
    if (!ok || getState() !== course) return;
    const restoreBank = Boolean(list.enabled && enabledCount() === 1 && bank.length);
    if (!removeList(list.id, restoreBank)) return toast(tr('Could not delete the list.', 'فهرست حذف نشد.'), 'bad');
    toast(tr('List deleted', 'فهرست حذف شد'));
    render();
  }

  render();
  return { el, closeDialog: () => dismissImport?.() };
}

// ---- Add-a-list dialog ----------------------------------------------------------

function defaultName() {
  const names = new Set(lists().map((l) => l.name));
  let n = lists().length + 1;
  const labeled = () => tr('My list {number}', 'فهرست {number}', { number: fmt(n) });
  while (names.has(labeled())) n += 1;
  return labeled();
}

function openAddDialog(onAdded) {
  const course = getState();
  const { source, target } = course;
  const from = languageName(source, LANGUAGES[source].name);
  const learns = languageName(target, LANGUAGES[target].name);
  const bank = new Set(bankWords(course).map((w) => w.w.toLowerCase()));
  const origin = document.activeElement;
  const defaultListName = defaultName();
  let parsed = { words: [], skipped: [], duplicates: 0, truncated: false };
  let closed = false;

  const name = h('input.text-input', { type: 'text', value: defaultListName, maxlength: 60, 'aria-label': tr('List name', 'نام فهرست') });
  const text = h('textarea.text-area', {
    rows: 8,
    spellcheck: false,
    placeholder: `${LANGUAGES[target].sample}, ${LANGUAGES[source].sample}`,
    'aria-label': tr('Words and meanings', 'واژه‌ها و معنی‌ها'),
    dir: 'auto',
    oninput: update,
  });
  const file = h('input', {
    type: 'file',
    accept: '.csv,.txt,.tsv,text/csv,text/plain',
    hidden: true,
    onchange: async (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (!f) return;
      try {
        text.value = await readTextFile(f, source, target);
      } catch {
        toast(tr('Could not read the word list.', 'فایل فهرست خوانده نشد.'), 'bad');
        return;
      }
      if (name.value === defaultListName) name.value = f.name.replace(/\.[^.]+$/, '').slice(0, 60);
      update();
    },
  });
  const summary = h('div.import-summary', { 'aria-live': 'polite' });
  const add = h('button.btn.primary', { onclick: submit, disabled: true }, tr('Add list', 'افزودن فهرست'));

  function update() {
    parsed = parseList(text.value, source);
    const n = parsed.words.length;
    const known = parsed.words.filter(([w]) => bank.has(w.toLowerCase())).length;
    const parts = [];
    if (n) parts.push(h('span.ok', icon('check'), tr(n === 1 ? '{count} word ready' : '{count} words ready', '{count} واژه آماده است', { count: fmt(n) })));
    if (parsed.skipped.length) {
      const lines = parsed.skipped.slice(0, 5).map((line) => fmt(line)).join(tr(', ', '، ')) + (parsed.skipped.length > 5 ? '…' : '');
      parts.push(h('span.warn', tr('{count} skipped ({lines}). Each line needs a word and its meaning.',
        '{count} خط نادیده گرفته شد ({lines}). در هر خط واژه و معنی آن را بنویسید.', { count: fmt(parsed.skipped.length), lines })));
    }
    if (parsed.duplicates) parts.push(h('span', tr(parsed.duplicates === 1 ? '{count} repeated entry skipped' : '{count} repeated entries skipped',
      '{count} واژهٔ تکراری نادیده گرفته شد', { count: fmt(parsed.duplicates) })));
    if (known) parts.push(h('span', tr('{count} built-in entries will use your meanings.', '{count} واژهٔ آماده با معنی‌های شما تمرین می‌شود.', { count: fmt(known) })));
    if (parsed.truncated) parts.push(h('span.warn', tr('Only the first {count} words are kept', 'فقط {count} واژهٔ نخست حفظ می‌شود.', { count: fmt(MAX_WORDS) })));
    summary.replaceChildren(...parts);
    add.disabled = !n || !name.value.trim();
  }
  name.addEventListener('input', update);

  function close() {
    if (closed) return;
    closed = true;
    overlay.inert = true;
    overlay.classList.remove('in');
    document.removeEventListener('keydown', onKey, true);
    origin?.focus();
    setTimeout(() => overlay.remove(), 260);
  }

  function submit() {
    if (closed || !parsed.words.length || getState() !== course) return close();
    const list = addList(name.value.trim(), parsed.words);
    if (!list) {
      toast(tr('Not enough browser storage for this list.', 'فضای ذخیرهٔ مرورگر کافی نیست.'), 'bad');
      return;
    }
    sfx.correct();
    toast(addedMessage(list.name, list.words.length), 'good');
    close();
    onAdded();
  }

  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };

  const overlay = h(
    'div.overlay',
    { onclick: (e) => e.target === overlay && close() },
    h(
      'div.dialog.wide',
      { role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Add a word list', 'افزودن فهرست واژه') },
      h('h2', tr('Add a word list', 'افزودن فهرست واژه')),
      h('p', tr('Paste one {target} word per line followed by its {source} meaning, or choose a CSV or text file.',
        'در هر خط یک واژه به {target} و معنی آن به {source} وارد کنید، یا یک فایل CSV یا TXT انتخاب کنید.', { target: learns, source: from })),
      h('label.field', h('span', tr('Name', 'نام')), name),
      text,
      h(
        'div.dialog-tools',
        h('button.btn.ghost', { onclick: () => file.click() }, icon('upload'), tr('Choose file', 'انتخاب فایل')),
        h('button.link-btn', { onclick: () => downloadText(templateCSV(source, target), 'word-list-template.csv') }, tr('Download template', 'دانلود الگو')),
        file,
      ),
      summary,
      h('div.dialog-actions', h('button.btn.ghost', { onclick: close }, tr('Cancel', 'لغو')), add),
    ),
  );
  document.body.append(overlay);
  document.addEventListener('keydown', onKey, true);
  requestAnimationFrame(() => {
    if (closed) return;
    overlay.classList.add('in');
    text.focus();
  });
  return close;
}
