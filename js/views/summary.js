import { h, icon, svg, countUp, fmt, burst, reduceMotion, wait } from '../ui.js';
import { getState, settings, streak } from '../store.js';
import { flowChart } from '../charts.js';
import { canSpeak, speak, stop } from '../speech.js';
import { languageAttrs } from '../languages.js';
import { tr } from '../i18n.js';
import { sfx } from '../sfx.js';
import { go } from '../router.js';

const R = 52;
const C = 2 * Math.PI * R;

export function summaryView(params) {
  if (!params.results?.length) return { redirect: 'home' };
  const { results, before, moves, ms, completed } = params;
  const n = results.length;
  const correct = results.filter((r) => r.correct).length;
  const pct = Math.round((correct / n) * 100);
  const missed = results.filter((r) => !r.correct);
  const days = streak();
  const accent = settings().accent;
  const { source, target } = getState();

  const title = pct === 100 ? tr('Flawless', 'بی‌نقص') : pct >= 85 ? tr('Excellent session', 'جلسهٔ عالی')
    : pct >= 60 ? tr('Solid progress', 'پیشرفت خوب') : tr('Every miss is a lesson', 'هر اشتباه فرصتی برای یادگیری است');
  const mins = Math.floor(ms / 60000);
  const secs = Math.round((ms % 60000) / 1000);
  const time = tr(mins ? '{minutes}m {seconds}s' : '{seconds}s', mins ? '{minutes} دقیقه و {seconds} ثانیه' : '{seconds} ثانیه',
    { minutes: fmt(mins), seconds: fmt(secs) });

  const pctNum = h('span.ring-num', '0');
  const ring = svg(
    `<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="ring-bg" cx="60" cy="60" r="${R}"/><circle class="ring-fg" cx="60" cy="60" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg>`,
  );
  const ringFg = ring.querySelector('.ring-fg');

  const flow = flowChart(before, moves);

  const el = h(
    'main.summary',
    h(
      'section.card.result',
      h('div.result-ring', ring, h('div.ring-label', pctNum, h('small', tr('%', '٪')))),
      h(
        'div.result-text',
        h('span.eyebrow', completed ? tr('Session complete', 'جلسه کامل شد') : tr('Session ended early', 'جلسه ناتمام ماند')),
        h('h1', title),
        h(
          'p.muted',
          tr('{correct} of {count} correct · {time}', '{correct} پاسخ درست از {count} · {time}',
            { correct: fmt(correct), count: fmt(n), time }),
        ),
        days > 0 && completed && h('span.pill.streak', icon('flame'), tr('{count}-day streak', '{count} روز پیاپی', { count: fmt(days) })),
      ),
    ),
    h(
      'section.card',
      h('header.card-head', h('div', h('h2', tr('How your cards moved', 'جابه‌جایی کارت‌ها')), h('p.muted', tr('Each dot is a word travelling to its new box.', 'هر نقطه واژه‌ای است که به جعبهٔ جدید می‌رود.')))),
      flow,
    ),
    missed.length > 0 &&
      h(
        'section.card.missed',
        h('header.card-head', h('div', h('h2', tr('Words to revisit', 'واژه‌های نیازمند مرور')), h('p.muted', tr('These are back in Box 1 and will return tomorrow.', 'این واژه‌ها به جعبهٔ ۱ برگشته‌اند و فردا مرور می‌شوند.')))),
        h(
          'ul.word-list',
          missed.map((r, i) =>
            h(
              'li',
              { style: { '--i': i } },
              h(
                'div.wl-term',
                h('b', languageAttrs(target), r.word.w),
                r.word.us && h('span.ipa', { dir: 'ltr' }, target === 'fa' ? r.word.us : `/${accent === 'uk' ? r.word.uk : r.word.us}/`),
              ),
              h('span.wl-meaning', languageAttrs(source), r.word.meaning),
              canSpeak(target) &&
                h(
                  'button.icon-btn.sm',
                  {
                    'aria-label': tr('Pronounce {word}', 'تلفظ {word}', { word: r.word.w }),
                    onclick: (e) => {
                      const b = e.currentTarget;
                      b.classList.add('speaking');
                      speak(r.word.say || r.word.w, { language: target }).then(() => b.classList.remove('speaking'));
                    },
                  },
                  icon('speaker'),
                ),
            ),
          ),
        ),
      ),
    h('div.summary-actions', h('button.btn.primary.lg', { onclick: () => (sfx.tap(), go('home')) }, tr('Done', 'تمام'))),
  );

  const onKey = (e) => {
    if (e.key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') go('home');
  };

  return {
    el,
    async mount() {
      document.addEventListener('keydown', onKey);
      sfx.complete();
      await wait(reduceMotion() ? 0 : 250);
      ringFg.style.transition = reduceMotion() ? 'none' : 'stroke-dashoffset 1.3s cubic-bezier(.2,.8,.2,1)';
      ringFg.setAttribute('stroke-dashoffset', String(C * (1 - pct / 100)));
      countUp(pctNum, pct, { duration: 1300 });
      if (pct >= 85) {
        setTimeout(() => {
          const r = ring.getBoundingClientRect();
          burst(r.left + r.width / 2, r.top + r.height / 2, {
            count: 22,
            spread: 120,
            colors: ['var(--box-1)', 'var(--box-3)', 'var(--box-5)', 'var(--good)'],
          });
        }, 1100);
      }
      await wait(reduceMotion() ? 0 : 900);
      const r = flow.getBoundingClientRect();
      if (r.bottom > window.innerHeight) {
        flow.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
        await wait(reduceMotion() ? 0 : 550);
      }
      flow.play();
    },
    unmount() {
      stop();
      document.removeEventListener('keydown', onKey);
    },
  };
}
