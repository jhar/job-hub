import { $, $$, esc } from './lib/dom.js';
import { latestDay, loadControls, state, unanswered } from './state.js';
import * as today from './views/today.js';
import * as quizzes from './views/quizzes.js';
import * as applications from './views/applications.js';
import * as insights from './views/insights.js';
import * as resumes from './views/resumes.js';
import * as rules from './views/rules.js';

/**
 * Each view module exports render() and, optionally, onClick/onInput/onChange/onKey handlers.
 * The router renders the view named by the URL hash and forwards events to it.
 */
const VIEWS = { today, quizzes, applications, insights, resumes, rules };
let current = today;

async function route() {
  const name = location.hash.slice(1);
  const tab = name in VIEWS ? name : 'today';
  current = VIEWS[tab];
  $$('.navlink').forEach((a) => a.setAttribute('aria-current', a.dataset.tab === tab ? 'page' : 'false'));
  try {
    await current.render();
    window.scrollTo(0, 0);
  } catch (err) {
    console.error(err);
    $('#view').innerHTML =
      '<div class="card card-b"><b>Couldn’t reach the server.</b><p class="muted">Is the job hub server running?</p></div>';
  }
}

/** Sidebar footer (current pace) and the unanswered-questions badge. */
function refreshChrome() {
  const c = state.controls;
  if (c) {
    $('#sidefoot').innerHTML =
      `Job search: <b class="${c.mode === 'pause' ? 'mode-pause' : ''}">${esc(c.mode)}</b><br>${c.daily_target}+ a weekday`;
  }
  const left = state.tracks.reduce((sum, { id }) => {
    const day = latestDay(id);
    return sum + (day ? unanswered(id, day) : 0);
  }, 0);
  const badge = $('#nav-quiz-badge');
  badge.hidden = !left;
  badge.textContent = left;
}

document.addEventListener('click', (event) => {
  const target = event.target.closest('button, [data-action]');
  if (target && !target.disabled) {
    current.onClick?.(target);
  }
});
document.addEventListener('input', (event) => current.onInput?.(event.target));
document.addEventListener('change', (event) => current.onChange?.(event.target));
document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.target.closest('input, textarea, select')) return;
  current.onKey?.(event);
});
document.addEventListener('view:rendered', refreshChrome);
addEventListener('hashchange', route);

loadControls().catch(() => {});
route();
