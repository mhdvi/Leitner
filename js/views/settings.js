import { h, icon, fmt, percent, toast, confirmDialog } from '../ui.js';
import {
  getState, interfaceLanguage, settings, updateSettings, exportData, removeCourse, resetProgress, storageBytes, requestPersistence, dayKey,
} from '../store.js';
import { bankWords, courseLevels, LEVEL_NAMES, LEVEL_TAGS } from '../words.js';
import { voicesFor, onVoices, currentVoice, canSpeak, speak, stop } from '../speech.js';
import { sfx } from '../sfx.js';
import { applyTheme } from '../theme.js';
import { go } from '../router.js';
import { listsSection } from './lists.js';
import { backupPicker, courseLabel } from './courses.js';
import { languagePicker } from '../language-picker.js';
import { LANGUAGES, hasOriginalBank } from '../languages.js';
import { tr } from '../i18n.js';

const credits = {
  en: 'Oxford 5000, Academic Word List, New Academic Word List and Academic Vocabulary List. Phonetics from Oxford and the CMU Pronouncing Dictionary.',
  it: 'Kelly Italian frequency list, OpenSubtitles, and Wiktionary via Kaikki.org.',
  de: 'Goethe-Zertifikat vocabulary lists, corpus frequencies, and Wiktionary phonetics via ipa-dict.',
  fr: 'FLELex (CENTAL/UCLouvain, CC BY-NC-SA 4.0), Lexique 3, and Wiktionary phonetics via ipa-dict.',
};
const levelNamesFa = {
  a1: 'مبتدی', a2: 'مقدماتی', b1: 'متوسط', b2: 'متوسط رو به بالا', c1: 'پیشرفته', ac: 'دانشگاهی',
};

function estimate(n) {
  const m = Math.max(1, Math.round((n * 7) / 60));
  return tr(m === 1 ? 'About {count} minute a day' : 'About {count} minutes a day', 'حدود {count} دقیقه در روز', { count: fmt(m) });
}

export function settingsView() {
  const s = () => settings();
  const course = getState();
  const { target } = course;
  const levels = courseLevels(course);
  const cleanups = [];

  // ---- Controls ----

  function stepper(value, { min, max, step, onChange, format = String }) {
    let v = value;
    const out = h('b.stepper-value', format(v));
    const set = (n) => {
      v = Math.max(min, Math.min(max, n));
      out.textContent = format(v);
      sfx.select();
      onChange(v);
    };
    return h(
      'div.stepper',
      h('button.icon-btn.sm', { 'aria-label': tr('Decrease', 'کاهش'), onclick: () => set(v - step) }, '−'),
      out,
      h('button.icon-btn.sm', { 'aria-label': tr('Increase', 'افزایش'), onclick: () => set(v + step) }, '+'),
    );
  }

  function segmented(options, value, onChange, label) {
    const btns = options.map(([val, text]) =>
      h(
        'button.seg',
        {
          'aria-pressed': String(val === value),
          onclick: () => {
            btns.forEach((b) => b.setAttribute('aria-pressed', String(b === btnFor(val))));
            sfx.select();
            onChange(val);
          },
        },
        text,
      ),
    );
    const btnFor = (val) => btns[options.findIndex((o) => o[0] === val)];
    return h('div.segmented', { role: 'group', 'aria-label': label }, btns);
  }

  function toggle(value, onChange, label) {
    const btn = h('button.switch', {
      role: 'switch',
      'aria-checked': String(value),
      'aria-label': label,
      onclick: () => {
        const on = btn.getAttribute('aria-checked') !== 'true';
        btn.setAttribute('aria-checked', String(on));
        onChange(on);
        sfx.toggle(on);
      },
    });
    return btn;
  }

  function range(value, { min, max, step, onChange, format }) {
    const out = h('span.range-value', format(value));
    const input = h('input', {
      type: 'range', min, max, step, value,
      oninput: (e) => {
        out.textContent = format(Number(e.target.value));
        onChange(Number(e.target.value));
      },
    });
    const sync = () => input.style.setProperty('--p', ((input.value - min) / (max - min)) * 100 + '%');
    input.addEventListener('input', sync);
    sync();
    return h('div.range', input, out);
  }

  const row = (title, desc, control) =>
    h('div.row', h('div.row-text', h('span.row-title', title), desc && h('span.row-desc', desc)), control);

  const section = (title, ...rows) => h('section.card.settings-group', h('h2', title), ...rows);

  // ---- Learning ----

  const dailyDesc = h('span', estimate(s().daily));
  const learning = section(
    tr('Learning', 'یادگیری'),
    row(tr('Questions per day', 'تعداد پرسش‌ها در روز'), dailyDesc, stepper(s().daily, {
      min: 5, max: 200, step: 5, format: fmt,
      onChange: (v) => {
        updateSettings({ daily: v });
        dailyDesc.textContent = estimate(v);
      },
    })),
    levels.length > 0 && row(
      tr('Start new words from', 'سطح شروع یادگیری واژه‌ها'),
      tr('Later levels follow, then earlier ones.', 'ابتدا واژه‌های سطح‌های بالاتر و سپس واژه‌های سطح‌های پایین‌تر می‌آیند.'),
      h(
        'select.select',
        { onchange: (e) => (updateSettings({ level: e.target.value }), sfx.select()), 'aria-label': tr('Starting level', 'سطح شروع') },
        levels.map((l) => h('option', { value: l, selected: s().level === l }, l === 'ac'
          ? tr(LEVEL_NAMES[l], levelNamesFa[l]) : `${LEVEL_TAGS[l]} · ${tr(LEVEL_NAMES[l], levelNamesFa[l])}`)),
      ),
    ),
    row(tr('Time per question', 'زمان هر پرسش'), tr('An unanswered card counts as wrong.', 'اگر پاسخ ندهید، کارت نادرست ثبت می‌شود.'), segmented(
      [5, 10, 15, 20].map((n) => [n, tr('{count}s', '{count} ث', { count: fmt(n) })]),
      s().timer,
      (v) => updateSettings({ timer: v }),
      tr('Seconds per question', 'ثانیه برای هر پرسش'),
    )),
  );

  // ---- Sound ----

  const voiceSelect = h('select.select', {
    'aria-label': tr('Voice', 'صدا'),
    onchange: (e) => {
      updateSettings({ voice: e.target.value });
      speak(LANGUAGES[target].sample);
    },
  });
  const testVoice = h('button.btn.ghost', { onclick: () => speak(LANGUAGES[target].sample) }, icon('speaker'), tr('Play sample', 'پخش نمونه'));
  const voiceNote = h('span');
  const fillVoices = () => {
    const list = voicesFor(target);
    const cur = currentVoice();
    voiceSelect.replaceChildren(
      h('option', { value: '', selected: !list.some((v) => v.voiceURI === s().voice) }, tr('Automatic', 'خودکار') + (cur && !s().voice ? ` (${cur.name})` : '')),
      ...list
        .slice()
        .sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name))
        .map((v) => h('option', { value: v.voiceURI, selected: s().voice === v.voiceURI }, `${v.name} — ${v.lang}`)),
    );
    voiceSelect.disabled = !list.length;
    testVoice.disabled = !canSpeak(target);
    voiceNote.textContent = target === 'fa' && !list.length
      ? tr('No on-device Persian voice is available in this browser.', 'مرورگر به صدای فارسی دستگاه دسترسی ندارد.')
      : tr('Voices available in your browser.', 'صداهای در دسترس در مرورگر شما.');
  };
  fillVoices();
  cleanups.push(onVoices(fillVoices));

  const sound = section(
    tr('Sound', 'صدا'),
    row(tr('Pronounce words automatically', 'تلفظ خودکار واژه‌ها'), tr('When each card appears.', 'هنگام نمایش هر کارت.'), toggle(s().autoSpeak, (v) => updateSettings({ autoSpeak: v }), tr('Pronounce automatically', 'تلفظ خودکار'))),
    target === 'en' && row(tr('Accent', 'لهجه'), tr('Voice and phonetic spelling.', 'صدا و آوانگاری.'), segmented([['us', tr('American', 'آمریکایی')], ['uk', tr('British', 'بریتانیایی')]], s().accent, (v) => {
      updateSettings({ accent: v, voice: '' });
      fillVoices();
      speak(LANGUAGES[target].sample);
    }, tr('Accent', 'لهجه'))),
    row(tr('Voice', 'صدا'), voiceNote, voiceSelect),
    row(tr('Speaking speed', 'سرعت گفتار'), null, range(s().rate, {
        min: 0.6, max: 1.2, step: 0.05,
        format: (v) => `${fmt(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}×`,
        onChange: (v) => updateSettings({ rate: v }),
      })),
    row(tr('Test the voice', 'آزمایش صدا'), null, testVoice),
    row(tr('Sound effects', 'جلوه‌های صوتی'), null, toggle(s().sfx, (v) => updateSettings({ sfx: v }), tr('Sound effects', 'جلوه‌های صوتی'))),
    row(tr('Effects volume', 'بلندی جلوه‌های صوتی'), null, range(s().volume, {
      min: 0, max: 1, step: 0.05,
      format: (v) => percent(Math.round(v * 100)),
      onChange: (v) => updateSettings({ volume: v }),
    })),
  );
  // Preview the volume when the slider is released.
  sound.querySelectorAll('input[type=range]').forEach((r, i, all) => {
    if (r === all[all.length - 1]) r.addEventListener('change', () => sfx.correct());
  });

  // ---- Appearance ----

  const appearance = section(
    tr('Appearance', 'ظاهر'),
    row(tr('App language', 'زبان برنامه'), null, languagePicker(() => go('settings', null, { replace: true }))),
    row(tr('Theme', 'پوسته'), null, segmented([['auto', tr('System', 'سیستم')], ['light', tr('Light', 'روشن')], ['dark', tr('Dark', 'تیره')]], s().theme, (v) => {
      updateSettings({ theme: v });
      applyTheme(v);
    }, tr('Theme', 'پوسته'))),
  );

  // ---- Data ----

  const learned = Object.keys(getState().cards).length;
  const persistNote = h('span', '');
  requestPersistence().then((ok) => {
    persistNote.textContent = ok ? tr(' Protected from automatic cleanup.', ' در برابر پاک‌سازی خودکار محافظت می‌شود.') : '';
  });

  const data = section(
    tr('Your data', 'داده‌های شما'),
    h(
      'p.group-note',
      icon('lock'),
      h('span', tr('Course progress is saved in this browser ({size}).', 'پیشرفت دوره در همین مرورگر ذخیره می‌شود ({size}).',
        { size: tr('{count} KB', '{count} کیلوبایت', { count: fmt(Math.ceil(storageBytes() / 1024)) }) }), persistNote),
    ),
    row(tr('Export course', 'پشتیبان‌گیری از دوره'), tr('{count} words with history.', 'سابقهٔ {count} واژه', { count: fmt(learned) }), h('button.btn.ghost', { onclick: onExport }, icon('download'), tr('Export', 'دانلود'))),
    row(tr('Restore from backup', 'بازیابی از نسخهٔ پشتیبان'), tr('Restores your course, word lists, and progress.', 'دوره، فهرست واژه‌ها و سابقهٔ یادگیری از فایل پشتیبان بازیابی می‌شوند.'), backupPicker(tr('Restore', 'بازیابی'))),
    row(tr('Reset progress', 'بازنشانی پیشرفت'), tr('Starts this course over.', 'یادگیری این دوره را از ابتدا شروع می‌کنید.'), h('button.btn.ghost.danger-text', { onclick: onReset }, icon('trash'), tr('Reset', 'بازنشانی'))),
    row(
      tr('Remove course', 'حذف دوره'),
      tr('Deletes this course, its progress, and its custom word lists.', 'این دوره، پیشرفت و فهرست‌های شخصی آن حذف می‌شوند.'),
      h('button.btn.ghost.danger-text', { onclick: onRemoveCourse }, tr('Remove course', 'حذف دوره')),
    ),
  );

  const sources = [course.source, target].map((code) => credits[code]).filter(Boolean);
  const originalBank = hasOriginalBank(course.source, target);
  const count = fmt(bankWords(course).length);
  const creditsLang = interfaceLanguage() === 'fa' ? 'en' : interfaceLanguage();
  const expandedCredit = 'Wiktionary contributors via WikDict, DBnary, and Wiktextract; OpenSubtitles frequency lists via FrequencyWords. CC BY-SA 4.0.';
  const about = section(tr('Vocabulary sources', 'منابع واژگان'),
    h('p.group-note', originalBank
      ? tr('{count} words.', '{count} واژه.', { count })
      : tr('{count} words from the original banks, Wiktionary dictionaries, and an everyday vocabulary list.',
        '{count} واژه از مجموعه‌های اصلی، فرهنگ‌های ویکی‌واژه و فهرست واژه‌های روزمره.', { count })),
    [...sources, ...(!originalBank ? [expandedCredit] : [])].map((credit) => h('p.group-note', { lang: creditsLang, dir: 'ltr' }, tr(credit, credit))));

  const wordLists = listsSection({ row, toggle });
  const el = h(
    'main.settings',
    h(
      'header.topbar',
      h('button.icon-btn', { 'aria-label': tr('Back', 'بازگشت'), onclick: () => (sfx.tap(), go('home')) }, icon('back')),
      h('h1.topbar-title', tr('Settings', 'تنظیمات')),
      h('span.spacer'),
    ),
    learning,
    wordLists.el,
    sound,
    appearance,
    data,
    about,
  );

  function onExport() {
    sfx.tap();
    const blob = new Blob([exportData()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: `leitner-${course.source}-${target}-${dayKey()}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(tr('Backup downloaded', 'نسخهٔ پشتیبان دانلود شد'), 'good');
  }

  async function onReset() {
    const ok = await confirmDialog({
      title: tr('Reset this course’s progress?', 'پیشرفت این دوره بازنشانی شود؟'),
      body: tr('Every word in this course goes back to not started.', 'سابقهٔ یادگیری واژه‌های این دوره پاک می‌شود.'),
      confirm: tr('Reset', 'بازنشانی'), cancel: tr('Cancel', 'لغو'),
      danger: true,
    });
    if (!ok || getState() !== course) return;
    if (!resetProgress()) return toast(tr('Could not reset progress', 'پیشرفت دوره بازنشانی نشد'), 'bad');
    toast(tr('Progress reset', 'پیشرفت بازنشانی شد'));
    go('home');
  }

  async function onRemoveCourse(event) {
    const trigger = event.currentTarget;
    const label = courseLabel(course);
    const confirmed = await confirmDialog({
      title: tr('Remove {course}?', 'دورهٔ «{course}» حذف شود؟', { course: label }),
      body: tr('This deletes the course’s review history, settings, and custom word lists.',
        'با حذف دوره، سابقهٔ مرور، تنظیمات و فهرست‌های شخصی آن پاک می‌شوند.'),
      confirm: tr('Remove course', 'حذف دوره'), cancel: tr('Cancel', 'لغو'), danger: true,
    });
    if (getState() !== course) return;
    if (!confirmed) {
      trigger.focus({ preventScroll: true });
      return;
    }
    if (!removeCourse(course.source, course.target)) {
      toast(tr('Could not remove the course.', 'دوره حذف نشد.'), 'bad');
      trigger.focus({ preventScroll: true });
      return;
    }
    applyTheme();
    toast(tr('Course removed', 'دوره حذف شد'), 'good');
    go('courses', null, { replace: true });
  }

  const onKey = (e) => {
    if (e.key === 'Escape' && !document.querySelector('.overlay')) go('home');
  };

  return {
    el,
    mount() {
      document.addEventListener('keydown', onKey);
    },
    unmount() {
      wordLists.closeDialog();
      stop();
      document.removeEventListener('keydown', onKey);
      cleanups.forEach((fn) => fn());
    },
  };
}
