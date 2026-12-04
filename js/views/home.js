import { h, icon, fmt, percent, countUp, toast } from '../ui.js';
import { getState, settings, dayStats, streak, updateSettings } from '../store.js';
import { boxCounts, dueCounts, plan, buildSession } from '../leitner.js';
import { activeWords } from '../words.js';
import { boxChart } from '../charts.js';
import { go } from '../router.js';
import { sfx, unlock as unlockAudio } from '../sfx.js';
import { unlock as unlockSpeech } from '../speech.js';
import { courseLabel } from './courses.js';
import { interfaceLocale, tr } from '../i18n.js';

export function homeView() {
  const s = settings();
  const counts = boxCounts();
  const due = dueCounts();
  const today = dayStats();
  const p = plan();
  const total = activeWords().all.length;
  const learning = total - counts[0];
  const goalDone = today.goal;
  const days = streak();

  const start = () => {
    unlockAudio();
    unlockSpeech();
    const words = buildSession(s.daily);
    if (!words.length) return;
    sfx.start();
    go('session', { words, before: boxCounts(), extra: goalDone });
  };

  const now = new Date();
  const locale = interfaceLocale();
  const dateLine = now.toLocaleDateString(locale === 'en-US' ? 'en-GB' : locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const cardsToday = p.reviews + p.fresh;

  const heroNum = h('span.hero-num', '0');
  const startBtn = h(
    'button.btn.primary.xl.start',
    { onclick: start, disabled: !cardsToday },
    h('span', goalDone ? tr('Practice more', 'تمرین بیشتر') : tr('Start', 'شروع')),
    icon('arrowRight'),
  );

  const hero = h(
    'section.card.hero',
    h('div.hero-top', h('span.eyebrow', dateLine), goalDone && h('span.pill.good', icon('check'), tr('Daily goal done', 'به هدف امروز رسیدید'))),
    h(
      'div.hero-main',
      h('div.hero-figure', heroNum, h('span.hero-unit', tr(cardsToday === 1 ? 'card' : 'cards', 'کارت'))),
      h(
        'p.hero-sub',
        !cardsToday
          ? tr('No cards are due today.', 'امروز کارتی برای مرور ندارید.')
          : goalDone
            ? tr('An extra round: {plan}.', 'تمرین بیشتر: {plan}', { plan: breakdown(p) })
            : tr('Today: {plan}.', 'امروز: {plan}', { plan: breakdown(p) }),
      ),
    ),
    startBtn,
    h('div.hero-keys', h('kbd', tr('Enter', 'Enter')), tr(' to start', ' برای شروع')),
  );

  const chart = boxChart(counts, due);
  const chartCard = h(
    'section.card.boxes-card',
    h(
      'header.card-head',
      h('div', h('h2', tr('Your Leitner boxes', 'جعبه‌های لایتنر شما')), h('p.muted',
        tr('{learning} learning · {new} not started · {total} total', '{learning} در حال یادگیری · {new} شروع‌نشده · {total} واژه',
          { learning: fmt(learning), new: fmt(counts[0]), total: fmt(total) }))),
    ),
    chart,
    h('p.chart-note', tr('A right answer moves a word up one box. A new word you already know starts in Box 2. A miss sends it back to Box 1. Higher boxes come back less often.', 'پاسخ درست واژه را یک جعبه بالا می‌برد. اگر واژهٔ جدید را بلد باشید، به جعبهٔ ۲ می‌رود. پاسخ نادرست آن را به جعبهٔ ۱ برمی‌گرداند. واژه‌های جعبه‌های بالاتر دیرتر تکرار می‌شوند.')),
  );

  const acc = accuracy();
  const stats = h(
    'section.stats',
    stat('flame', days, tr('day streak', 'روز پیاپی'), 'streak'),
    stat('target', acc === null ? '—' : percent(acc), tr('accuracy', 'دقت'), 'acc'),
    stat('award', counts[5], tr('in Box 5', 'در جعبهٔ ۵'), 'master'),
  );

  const el = h(
    'main.home',
    h(
      'header.topbar',
      h('button.btn.ghost.course-back', { onclick: () => (sfx.tap(), go('courses')) }, icon('back'), tr('My courses', 'دوره‌های من')),
      h('button.icon-btn', { 'aria-label': tr('Settings', 'تنظیمات'), onclick: () => (sfx.tap(), go('settings')) }, icon('settings')),
    ),
    h('h1.course-home-title', courseLabel(getState())),
    total ? [hero, chartCard, stats] : h('section.card.course-empty',
      h('h2', tr('Built-in words are paused', 'واژه‌های آماده غیرفعال‌اند')),
      h('button.btn.primary', { onclick: () => {
        if (updateSettings({ bank: true })) go('home');
        else toast(tr('Could not enable the word bank.', 'واژه‌های آماده فعال نشدند.'), 'bad');
      } }, icon('layers'), tr('Enable built-in words', 'فعال‌سازی واژه‌های آماده'))),
    h('footer.privacy', icon('lock'), tr('Your progress is stored only on this device.', 'پیشرفت شما فقط روی همین دستگاه ذخیره می‌شود.')),
  );

  const onKey = (e) => {
    if (e.key === 'Enter' && !e.repeat && document.activeElement?.tagName !== 'BUTTON') start();
  };

  return {
    el,
    mount() {
      if (!total) return;
      countUp(heroNum, cardsToday, { duration: 700, delay: 120 });
      chart.animateIn(200);
      el.querySelectorAll('[data-count]').forEach((n, i) => countUp(n, Number(n.dataset.count), { delay: 300 + i * 80 }));
      document.addEventListener('keydown', onKey);
    },
    unmount() {
      document.removeEventListener('keydown', onKey);
    },
  };
}

function breakdown(p) {
  const parts = [];
  if (p.reviews) parts.push(tr(p.reviews === 1 ? '{count} review' : '{count} reviews', '{count} مرور', { count: fmt(p.reviews) }));
  if (p.fresh) parts.push(tr(p.fresh === 1 ? '{count} new word' : '{count} new words', '{count} واژهٔ جدید', { count: fmt(p.fresh) }));
  return parts.join(' + ');
}

function stat(iconName, value, label, cls) {
  const num = typeof value === 'number' ? h('b', { 'data-count': value }, '0') : h('b', value);
  return h('div.stat', { class: cls }, h('span.stat-icon', icon(iconName)), h('div', num, h('span', label)));
}

function accuracy() {
  let q = 0;
  let c = 0;
  for (const d of Object.values(getState().days)) {
    q += d.q;
    c += d.c;
  }
  return q ? Math.round((c / q) * 100) : null;
}
