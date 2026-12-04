import { activeCourse, legacyEnglishUser } from './store.js';
import { register, start } from './router.js';
import { applyTheme } from './theme.js';
import { applyLanguage } from './i18n.js';
import { coursesView, newCourseView } from './views/courses.js';
import { homeView } from './views/home.js';
import { sessionView } from './views/session.js';
import { summaryView } from './views/summary.js';
import { settingsView } from './views/settings.js';

applyTheme();
applyLanguage();

const guarded = (view) => (params) => (activeCourse() ? view(params) : { redirect: 'courses' });

const startView = legacyEnglishUser && activeCourse() ? 'home' : 'courses';
register('welcome', () => ({ redirect: startView }));
register('courses', coursesView);
register('new-course', newCourseView);
register('home', guarded(homeView));
register('session', guarded(sessionView));
register('summary', guarded(summaryView));
register('settings', guarded(settingsView));

start(document.getElementById('app'), startView);

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker not registered', e));
  });
}
