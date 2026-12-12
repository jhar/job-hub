import { api } from '../lib/api.js';
import { $, card, each, esc, mount, pageHead, percent, progress } from '../lib/dom.js';
import { addDays, formatDate, isISODate, parseDate, toISODate, weekStart } from '../lib/dates.js';
import { byNewest, isActive, isSent, latestNote, stageBadge } from '../lib/applications.js';
import { latestDay, loadApplications, loadControls, loadTracks, state, unanswered } from '../state.js';

const CHART_DAYS = 14;

export async function render() {
  await Promise.all([
    loadTracks(),
    loadApplications(),
    loadControls(),
    api.get('/api/events').then((events) => (state.events = events)),
    api.get('/api/safety').then(
      (s) => (state.safety = s),
      () => (state.safety = null),
    ),
  ]);

  const today = toISODate();
  const tracks = trackProgress();
  const upcoming = state.events.filter((e) => e.date >= today).slice(0, 6);

  mount(`
    ${pageHead('Today', esc(new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })))}
    ${safetyAlert()}
    ${nextUp(
      upcoming.find((e) => e.date === today),
      tracks.find((t) => t.left),
    )}
    <div class="grid g2 spaced">
      ${card('Daily practice', each(tracks, trackRow), '<a class="small" href="#quizzes">All quizzes</a>')}
      ${card('Schedule', schedule(upcoming, today), '<button class="btn ghost" data-action="toggle-event-form">+ Add</button>')}
    </div>
    ${card('Applications sent', sentSummary(today), '<a class="small" href="#applications">Details</a>', 'spaced')}
    ${activeConversations()}`);

  $('#event-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    state.events = await api.post('/api/events', Object.fromEntries(new FormData(event.target)));
    render();
  });
}

export function onClick(target) {
  const { action, id } = target.dataset;
  if (action === 'toggle-event-form') $('#event-form').classList.toggle('open');
  else if (action === 'delete-event') api.delete(`/api/events?id=${encodeURIComponent(id)}`).then(render);
  else if (action === 'clear-alert') api.post('/api/safety/clear').then(render);
}

function trackProgress() {
  return state.tracks
    .map(({ id, label }) => {
      const day = latestDay(id);
      if (!day) return null;
      const total = day.questions.filter((q) => !q.hidden).length;
      const left = unanswered(id, day);
      return { id, label, day, total, left, done: total - left };
    })
    .filter(Boolean);
}

function safetyAlert() {
  const alert = state.safety?.alert;
  if (!alert) return '';
  return `
    <section class="card alert spaced"><div class="card-b">
      <b>Records got smaller since the last good snapshot</b>
      <p class="muted">${esc(alert.drops.join(', '))}. Nothing was lost: every hourly copy is kept in
        backups/hub until this is cleared, and the last good one is ${esc(alert.last_good)}.
        If the drop was on purpose (like merging duplicates), clear this.</p>
      <button class="btn" data-action="clear-alert">The change was intended, clear it</button>
    </div></section>`;
}

function nextUp(call, unfinished) {
  let next;
  if (call) {
    next = {
      label: `Today${call.time ? ` at ${call.time}` : ''}`,
      title: [call.title, call.company].filter(Boolean).join(' · '),
      button: "Today's quiz",
    };
  } else if (unfinished) {
    const n = unfinished.left;
    next = { label: 'Up next', title: `${unfinished.label}: ${n} question${n > 1 ? 's' : ''} left`, button: 'Start' };
  } else {
    next = { label: 'All caught up', title: 'Nothing left for today.', button: 'Extra practice' };
  }
  return `
    <div class="next spaced">
      <div><small>${esc(next.label)}</small><b>${esc(next.title)}</b></div>
      <a class="btn" href="#quizzes">${esc(next.button)}</a>
    </div>`;
}

function trackRow(t) {
  const topic = t.day.title ? `<span class="faint small"> · ${esc(t.day.title)}</span>` : '';
  const status = t.left
    ? `<span class="small muted">${t.done} of ${t.total}</span>`
    : '<span class="small done-text">Done</span>';
  return `
    <div class="track">
      <a href="#quizzes">${esc(t.label)}${topic}</a>${status}
      ${progress(percent(t.done, t.total), !t.left)}
    </div>`;
}

function schedule(upcoming, today) {
  const rows = each(
    upcoming,
    (e) => `
      <li>
        <div class="when ${e.date === today ? 'today' : ''}">
          <span>${formatDate(e.date, { weekday: 'short' })}</span><b>${parseDate(e.date).getDate()}</b>
        </div>
        <div class="grow">
          <div class="strong">${esc(e.title)}</div>
          <div class="small muted">${[e.time, e.company].filter(Boolean).map(esc).join(' · ')}</div>
        </div>
        <button class="btn ghost" data-action="delete-event" data-id="${esc(e.id)}" aria-label="Remove ${esc(e.title)}">×</button>
      </li>`,
    '<li class="empty">Nothing scheduled.</li>',
  );
  return `
    <ul class="list">${rows}</ul>
    <form class="addev" id="event-form">
      <input name="date" type="date" required value="${today}" aria-label="Date">
      <input name="time" placeholder="Time" aria-label="Time">
      <input name="title" placeholder="What" required aria-label="What">
      <input name="company" placeholder="Company" aria-label="Company">
      <button class="btn primary">Add</button>
    </form>`;
}

function sentSummary(today) {
  const sent = state.applications.filter(isSent);
  const dated = sent.filter((a) => isISODate(a.applied_at));
  const count = (test) => dated.filter((a) => test(a.applied_at)).length;
  const monday = weekStart(today);

  const perDay = Array.from({ length: CHART_DAYS }, (_, i) => {
    const day = addDays(today, i - CHART_DAYS + 1);
    return count((d) => d === day);
  });
  const max = Math.max(1, ...perDay);
  const target = state.controls?.daily_target ?? 0;

  return `
    <div class="grid g4">
      <div class="stat"><b>${count((d) => d === today)}</b><span>Today · goal ${target}+</span></div>
      <div class="stat"><b>${count((d) => d >= monday && d <= today)}</b><span>This week</span></div>
      <div class="stat"><b>${count((d) => d.slice(0, 7) === today.slice(0, 7))}</b><span>This month</span></div>
      <div class="stat"><b>${sent.length}</b><span>All time</span></div>
    </div>
    <div class="bars" style="margin-top:16px" title="Last ${CHART_DAYS} days">
      ${perDay.map((v) => `<i class="${v ? '' : 'zero'}" style="height:${percent(v, max)}%" title="${v}"></i>`).join('')}
    </div>
    <div class="small faint bars-legend"><span>2 weeks ago</span><span>Today</span></div>`;
}

function activeConversations() {
  const active = state.applications.filter(isActive).sort(byNewest);
  const rows = each(
    active,
    (a) => {
      const badge = stageBadge(a.status);
      return `
        <tr>
          <td><div class="strong">${esc(a.company)}</div><div class="small muted">${esc(a.role)}</div></td>
          <td><span class="badge ${badge.tone}">${esc(badge.label)}</span></td>
          <td class="hide-sm small muted"><span class="clip">${esc(latestNote(a))}</span></td>
        </tr>`;
    },
    '<tr><td colspan="3" class="empty">Nothing active.</td></tr>',
  );
  return card(
    'Active conversations',
    `<div class="scroll"><table>
      <thead><tr><th>Company</th><th>Stage</th><th class="hide-sm">Latest</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`,
    `<span class="badge">${active.length}</span>`,
  );
}
