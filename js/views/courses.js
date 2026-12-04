import { h, icon, confirmDialog, fmt, logo, toast } from '../ui.js';
import { activeCourse, importData, openCourse, readBackup, requestPersistence, savedCourses, today } from '../store.js';
import { LANGUAGES, LANGUAGE_CODES, courseId, languageAttrs } from '../languages.js';
import { languageName, tr } from '../i18n.js';
import { languagePicker } from '../language-picker.js';
import { activeWords, bankWords } from '../words.js';
import { applyTheme } from '../theme.js';
import { go } from '../router.js';

const name = (code) => languageName(code, LANGUAGES[code].name);

export function courseLabel({ source, target }) {
  return tr('{target} from {source}', 'یادگیری {target} با {source}', { target: name(target), source: name(source) });
}

function header(onChange) {
  return h('header.course-header',
    h('div.brand', logo(), h('span', tr('Leitner Words', 'لایتنر'))),
    languagePicker(onChange),
  );
}

function enter(source, target) {
  if (!openCourse(source, target)) {
    toast(tr('Could not save the course. Check your browser storage.', 'دوره ذخیره نشد. فضای مرورگر را بررسی کنید.'), 'bad');
    return;
  }
  applyTheme();
  requestPersistence();
  go('home');
}

export function backupPicker(label = tr('Restore from backup', 'بازیابی از نسخهٔ پشتیبان')) {
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: restore });
  return h('div', h('button.btn.ghost', { onclick: () => file.click() }, icon('upload'), label), file);

  async function restore() {
    const selected = file.files?.[0];
    file.value = '';
    if (!selected) return;
    try {
      const backup = readBackup(await selected.text());
      const exists = savedCourses().some((course) => course.source === backup.source && course.target === backup.target);
      if (exists) {
        const ok = await confirmDialog({
          title: tr('Replace this course?', 'این دوره جایگزین شود؟'),
          body: tr('This backup will replace the word lists, settings, and progress for {course}.',
            'این نسخهٔ پشتیبان جایگزین فهرست واژه‌ها، تنظیمات و پیشرفت فعلی دورهٔ «{course}» می‌شود.', { course: courseLabel(backup) }),
          confirm: tr('Replace course', 'جایگزینی دوره'), cancel: tr('Cancel', 'لغو'), danger: true,
        });
        if (!ok) return;
      }
      importData(backup);
      applyTheme();
      toast(tr('Course restored', 'دوره بازیابی شد'), 'good');
      go('home');
    } catch (error) {
      toast(tr(error instanceof DOMException ? 'Could not restore this backup.' : error.message,
        'بازیابی از این نسخهٔ پشتیبان ممکن نبود.', error.cause), 'bad');
    }
  }
}

export function coursesView() {
  const courses = savedCourses();
  if (!courses.length) return { redirect: 'new-course' };
  const rows = courses.map((course) => {
    const { all } = activeWords(course);
    const day = today();
    const due = all.filter((word) => course.cards[word.key]?.d <= day).length;
    const detail = !all.length ? tr('Built-in words are paused', 'واژه‌های آماده غیرفعال‌اند')
      : due ? tr(due === 1 ? '{count} review due' : '{count} reviews due', '{count} کارت برای مرور', { count: fmt(due) })
        : tr('No reviews due', 'کارتی برای مرور نیست');
    return h('li.course-row',
      h('div.course-row-name', h('h2', name(course.target)), h('p.muted', tr('From {source}', 'با زبان {source}', { source: name(course.source) }))),
      h('p.course-status', detail),
      h('button.btn.primary', {
        'aria-label': tr('Continue {course}', 'ادامهٔ {course}', { course: courseLabel(course) }),
        onclick: () => enter(course.source, course.target),
      }, tr('Continue', 'ادامه'), icon('arrowRight')),
    );
  });
  return {
    el: h('main.courses', header(() => go('courses', null, { replace: true })),
      h('div.course-page-title', h('h1', tr('My courses', 'دوره‌های من')),
        h('button.btn.primary', { onclick: () => go('new-course') }, tr('+ New course', '+ دورهٔ جدید'))),
      h('ul.course-list', rows),
      h('footer.course-footer', backupPicker()),
    ),
  };
}

export function newCourseView(params) {
  const previous = activeCourse();
  const selection = { source: params.source || previous?.source || 'fa', target: params.target || '' };
  const preview = h('div.course-preview');
  const courseNote = h('p.course-note', { role: 'status' });
  const submit = h('button.btn.primary.lg.block', { type: 'submit' });
  const courses = savedCourses();

  function languageChoices(field, label) {
    const inputs = LANGUAGE_CODES.map((code) => h('input', {
      type: 'radio', name: field, value: code, checked: selection[field] === code, required: true,
      onchange: () => {
        selection[field] = code;
        update();
      },
    }));
    const el = h('fieldset.course-languages', h('legend', label),
      h('div.course-language-list', inputs.map((input) => h('label.course-language', input, h('span', name(input.value))))));
    return { el, inputs };
  }

  const sourceGroup = languageChoices('source', tr('I know', 'زبانی که بلدم'));
  const targetGroup = languageChoices('target', tr('I want to learn', 'می‌خواهم یاد بگیرم'));

  function update() {
    const { source, target } = selection;
    for (const input of sourceGroup.inputs) input.disabled = input.value === target;
    for (const input of targetGroup.inputs) input.disabled = input.value === source;
    const id = courseId(source, target);
    const existing = courses.some((course) => course.source === source && course.target === target);
    const count = id ? bankWords(selection).length : 0;
    preview.hidden = !id;
    preview.replaceChildren();
    if (id) {
      preview.append(h('span', { ...languageAttrs(target), class: 'preview-word' }, LANGUAGES[target].sample),
        icon('arrowRight'), h('span', languageAttrs(source), LANGUAGES[source].sample));
    }
    courseNote.textContent = !id ? '' : existing ? tr('This course is already in your library.', 'این دوره در فهرست دوره‌های شماست.')
      : tr('{count} built-in words', '{count} واژهٔ آماده', { count: fmt(count) });
    submit.disabled = !id;
    submit.replaceChildren(tr(existing ? 'Continue course' : 'Start learning',
      existing ? 'ادامهٔ دوره' : 'شروع یادگیری'), icon('arrowRight'));
  }

  const form = h('form.course-form', {
    onsubmit: (event) => {
      event.preventDefault();
      if (courseId(selection.source, selection.target)) enter(selection.source, selection.target);
    },
  },
  h('div.course-fields', sourceGroup.el, targetGroup.el),
  preview, courseNote, submit);
  update();

  return {
    el: h('main.courses.course-setup',
      header(() => go('new-course', selection, { replace: true })),
      courses.length > 0 && h('button.btn.ghost.course-back', { onclick: () => go('courses') }, icon('back'), tr('My courses', 'دوره‌های من')),
      h('div.course-page-title', h('h1', tr('Choose your languages', 'زبان‌ها را انتخاب کنید'))),
      form,
      h('footer.course-footer', backupPicker()),
    ),
  };
}
