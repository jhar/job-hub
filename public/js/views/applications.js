import { $, each, esc, mount, pageHead, percent, segmented } from '../lib/dom.js';
import { addDays, formatDate, isISODate, toISODate, weekStart } from '../lib/dates.js';
import { INTERVIEWING, byNewest, gotReply, isSent, stageBadge, stageLabel } from '../lib/applications.js';
import { loadApplications, state } from '../state.js';

const PERIODS = [
  ['daily', 'Daily'],
  ['weekly', 'Weekly'],
  ['monthly', 'Monthly'],
  ['totals', 'Totals'],
];
const MAX_ROWS = 200;

const view = { period: 'daily', search: '', status: '' };

export async function render() {
  await loadApplications();
  draw();
}

export function onClick(target) {
  if (target.dataset.period) {
    view.period = target.dataset.period;
    draw();
  }
}

export function onInput(target) {
  if (target.id === 'app-search') {
    view.search = target.value;
    const caret = target.selectionStart;
    draw();
    const input = $('#app-search');
    input.focus();
    input.setSelectionRange(caret, caret);
  } else if (target.id === 'app-status') {
    view.status = target.value;
    draw();
  }
}

function draw() {
  const apps = state.applications;
  const sent = apps.filter(isSent);
  const replies = sent.filter(gotReply).length;
  const interviews = sent.filter((a) => INTERVIEWING.includes(a.status)).length;
  const stat = (value, label) => `<div class="card card-b stat"><b>${value}</b><span>${label}</span></div>`;

  mount(`
    ${pageHead('Applications', 'From applications.csv in your data folder.', segmented('period', PERIODS, view.period, 'Period'))}
    <div class="grid g4 spaced">
      ${stat(sent.length, 'Sent')}
      ${stat(replies, `Got a reply · ${percent(replies, sent.length)}%`)}
      ${stat(interviews, 'Interviews and screens')}
      ${stat(apps.filter((a) => a.status === 'skipped').length, 'Skipped')}
    </div>
    <section class="card card-b spaced">${view.period === 'totals' ? totals(apps, sent) : timeline(sent)}</section>
    ${table(apps)}`);
}

/** Bars per day (last 14), week (last 12) or month (all). Each bucket is [label, count, tooltip]. */
function buckets(sent) {
  const dated = sent.filter((a) => isISODate(a.applied_at)).map((a) => a.applied_at);
  const count = (test) => dated.filter(test).length;
  const today = toISODate();

  if (view.period === 'daily') {
    return Array.from({ length: 14 }, (_, i) => {
      const day = addDays(today, i - 13);
      return [
        formatDate(day, { weekday: 'narrow' }),
        count((d) => d === day),
        formatDate(day, { month: 'short', day: 'numeric' }),
      ];
    });
  }
  if (view.period === 'weekly') {
    const thisWeek = weekStart(today);
    return Array.from({ length: 12 }, (_, i) => {
      const start = addDays(thisWeek, -7 * (11 - i));
      const end = addDays(start, 7);
      return [
        formatDate(start, { month: 'numeric', day: 'numeric' }),
        count((d) => d >= start && d < end),
        `Week of ${formatDate(start, { month: 'short', day: 'numeric' })}`,
      ];
    });
  }
  const months = [...new Set(dated.map((d) => d.slice(0, 7)))].sort();
  return months.map((m) => [
    formatDate(`${m}-15`, { month: 'short' }),
    count((d) => d.startsWith(m)),
    formatDate(`${m}-15`, { month: 'long', year: 'numeric' }),
  ]);
}

function timeline(sent) {
  const bars = buckets(sent);
  const max = Math.max(1, ...bars.map(([, n]) => n));
  const total = bars.reduce((sum, [, n]) => sum + n, 0);
  const unit = { daily: 'day', weekly: 'week', monthly: 'month' }[view.period];
  return `
    <div class="small muted">${total} sent · about ${Math.round(total / Math.max(1, bars.length))} per ${unit}</div>
    <div class="chart">
      ${bars
        .map(
          ([label, n, tip]) =>
            `<div title="${esc(tip)}: ${n}"><span>${n || ''}</span><i class="${n ? '' : 'zero'}" style="height:${percent(n, max)}%"></i><em>${esc(label)}</em></div>`,
        )
        .join('')}
    </div>`;
}

function totals(apps, sent) {
  const byStatus = {};
  for (const a of apps) byStatus[a.status || 'blank'] = (byStatus[a.status || 'blank'] ?? 0) + 1;
  const maxStatus = Math.max(1, ...Object.values(byStatus));

  const byPlatform = {};
  for (const a of sent) {
    const p = (byPlatform[a.platform || 'Unknown'] ??= { sent: 0, replies: 0, interviews: 0 });
    p.sent++;
    if (gotReply(a)) p.replies++;
    if (INTERVIEWING.includes(a.status)) p.interviews++;
  }

  const statusRows = Object.entries(byStatus)
    .sort((a, b) => b[1] - a[1])
    .map(
      ([s, n]) => `
        <div class="hbar">
          <span>${esc(stageLabel(s))}</span>
          <div class="progress"><i style="width:${percent(n, maxStatus)}%"></i></div>
          <span class="num small">${n}</span>
        </div>`,
    )
    .join('');

  const platformRows = Object.entries(byPlatform)
    .sort((a, b) => b[1].sent - a[1].sent)
    .slice(0, 10)
    .map(
      ([name, p]) => `
        <tr>
          <td>${esc(name)}</td>
          <td class="num">${p.sent}</td>
          <td class="num">${p.replies} <span class="faint">${percent(p.replies, p.sent)}%</span></td>
          <td class="num">${p.interviews}</td>
        </tr>`,
    )
    .join('');

  return `
    <div class="grid g2">
      <div><h2 class="subhead">By status</h2>${statusRows}</div>
      <div>
        <h2 class="subhead">By platform</h2>
        <div class="scroll"><table>
          <thead><tr><th>Platform</th><th class="num">Sent</th><th class="num">Replies</th><th class="num">Interviews</th></tr></thead>
          <tbody>${platformRows}</tbody>
        </table></div>
      </div>
    </div>`;
}

function table(apps) {
  const statuses = [...new Set(apps.map((a) => a.status).filter(Boolean))].sort();
  const query = view.search.toLowerCase();
  const matches = apps
    .filter((a) => !view.status || a.status === view.status)
    .filter((a) => !query || `${a.company} ${a.role} ${a.notes}`.toLowerCase().includes(query))
    .sort(byNewest);

  const rows = each(matches.slice(0, MAX_ROWS), (a) => {
    const badge = stageBadge(a.status);
    const role = a.jd_link
      ? `<a href="${esc(a.jd_link)}" target="_blank" rel="noopener">${esc(a.role)}</a>`
      : esc(a.role);
    const date = isISODate(a.applied_at) ? formatDate(a.applied_at, { month: 'short', day: 'numeric' }) : '—';
    return `
      <tr>
        <td class="small muted nowrap">${esc(date)}</td>
        <td class="strong">${esc(a.company)}</td>
        <td>${role}</td>
        <td><span class="badge ${badge.tone}">${esc(badge.label)}</span></td>
        <td class="hide-sm small muted">${esc(a.platform)}</td>
        <td class="hide-sm small muted">${esc(a.salary)}</td>
      </tr>`;
  });

  const footer =
    matches.length > MAX_ROWS
      ? `Showing ${MAX_ROWS} of ${matches.length}. Search to narrow it down.`
      : `${matches.length} row${matches.length === 1 ? '' : 's'}`;

  return `
    <section class="card card-b">
      <div class="filters">
        <input type="search" id="app-search" placeholder="Search company, role or notes" value="${esc(view.search)}" aria-label="Search">
        <select id="app-status" aria-label="Status">
          <option value="">All statuses</option>
          ${statuses.map((s) => `<option value="${esc(s)}" ${s === view.status ? 'selected' : ''}>${esc(stageLabel(s))}</option>`).join('')}
        </select>
      </div>
      <div class="scroll"><table>
        <thead><tr><th>Date</th><th>Company</th><th>Role</th><th>Status</th><th class="hide-sm">Platform</th><th class="hide-sm">Pay</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p class="small muted" style="margin:12px 0 0">${footer}</p>
    </section>`;
}
