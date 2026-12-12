import { api } from '../lib/api.js';
import { $, each, esc, mount, pageHead, percent, progress } from '../lib/dom.js';
import { formatDay } from '../lib/dates.js';
import { answerKey, loadTracks, state } from '../state.js';

const LETTERS = 'ABCD';
const BANK = 'bank';

/** Which day is open and which question within it. Survives tab switches. */
const view = { date: null, index: null, dates: [] };

export async function render() {
  await Promise.all([loadTracks(), loadStats()]);
  view.dates = allDates();
  if (!view.dates.includes(view.date)) openDay(view.dates.find((d) => d !== BANK) ?? view.dates[0]);
  draw();
}

export function onClick(target) {
  const { action, day, index, option, lesson } = target.dataset;
  if (option != null) pick(Number(option));
  else if (index != null) go(Number(index));
  else if (action === 'prev') go(view.index - 1);
  else if (action === 'next') go(view.index + 1);
  else if (action === 'day') switchDay(day);
  else if (action === 'ask-more') askForMore();
  else if (lesson) {
    const el = $(`#lesson-${lesson}`);
    el.open = true;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

export function onKey(event) {
  const option = LETTERS.indexOf(event.key.toUpperCase());
  if (option >= 0) pick(option);
  else if (event.key === 'ArrowRight') $('[data-action="next"]')?.click();
  else if (event.key === 'ArrowLeft') $('[data-action="prev"]')?.click();
}

export function onChange(target) {
  if (target.id === 'quiz-day') switchDay(target.value);
}

// ---------- data ----------

const loadStats = async () => (state.stats = await api.get('/api/quiz/stats'));

/** Every date that has questions in any track, newest first, with the bank last. */
function allDates() {
  const dates = new Set(state.tracks.flatMap(({ id }) => state.quiz[id].days.map((d) => d.date)));
  const dated = [...dates]
    .filter((d) => d !== BANK)
    .sort()
    .reverse();
  return dates.has(BANK) ? [...dated, BANK] : dated;
}

/** One day's questions from every track, interleaved so tracks alternate. */
function questionsFor(date) {
  const perTrack = state.tracks.map(({ id, label }) => {
    const day = state.quiz[id].days.find((d) => d.date === date);
    if (!day) return [];
    return day.questions.map((q, i) => ({ track: id, label, day, date, i, q })).filter((item) => !item.q.hidden);
  });
  const longest = Math.max(0, ...perTrack.map((list) => list.length));
  return Array.from({ length: longest }, (_, round) => perTrack.map((list) => list[round]))
    .flat()
    .filter(Boolean);
}

const pickOf = (item) => state.quiz[item.track].picks[answerKey(item.date, item.i)];

function score(items) {
  const answered = items.filter((item) => pickOf(item) != null);
  const correct = answered.filter((item) => pickOf(item) === item.q.answer);
  return { correct: correct.length, answered: answered.length, total: items.length };
}

// ---------- actions ----------

function openDay(date) {
  view.date = date;
  const firstOpen = questionsFor(date).findIndex((item) => pickOf(item) == null);
  view.index = Math.max(0, firstOpen);
}

function switchDay(date) {
  openDay(date);
  draw();
  window.scrollTo(0, 0);
}

function go(index) {
  view.index = index;
  draw();
}

async function pick(option) {
  const item = questionsFor(view.date)[view.index];
  const { picks } = state.quiz[item.track];
  const key = answerKey(item.date, item.i);
  if (picks[key] != null) return;

  picks[key] = option; // show the result right away
  draw();
  try {
    await api.post('/api/quiz/answer', { track: item.track, date: item.date, q: item.i, pick: option });
    await loadStats();
  } catch {
    delete picks[key];
  }
  draw();
}

async function askForMore() {
  await Promise.all(state.tracks.map(({ id }) => api.post('/api/quiz/more', { track: id })));
  $('#more-message').textContent = 'Requested. Claude adds a fresh batch on its next run.';
}

// ---------- rendering ----------

function draw() {
  const head = pageHead(
    'Quizzes',
    "A mixed daily set across everything you're training. Pick an answer to see why each option is right or wrong.",
  );
  if (!view.dates.length) {
    mount(
      `${head}<div class="card card-b empty">Nothing here yet. Ask Claude to write today's quiz into quiz/quizzes.json in your data folder.</div>`,
    );
    return;
  }

  const items = questionsFor(view.date);
  view.index = Math.min(view.index, items.length - 1);
  const item = items[view.index];

  mount(`
    ${head}
    <div class="qlayout">
      <div>
        ${dayPicker()}
        ${scoreBar(score(items))}
        ${lessons()}
        <section class="card card-b">
          <div class="steps">${items.map(stepDot).join('')}</div>
          <div class="qmeta"><span>Question ${view.index + 1} of ${items.length}</span><span>${esc(item.q.area)}</span></div>
          ${question(item)}
          ${finished(items)}
          <div class="qfoot">
            <button class="btn ghost" data-action="prev" ${view.index === 0 ? 'disabled' : ''}>← Back</button>
            ${view.index < items.length - 1 ? '<button class="btn primary" data-action="next">Next →</button>' : dayButton()}
          </div>
        </section>
      </div>
      ${accuracy()}
    </div>`);
}

function dayPicker() {
  const dated = view.dates.filter((d) => d !== BANK);
  const pos = dated.indexOf(view.date);
  const inBank = view.date === BANK;
  const option = (d) =>
    `<option value="${esc(d)}" ${d === view.date ? 'selected' : ''}>${d === BANK ? 'Extra practice' : esc(formatDay(d))}</option>`;
  const bank = view.dates.includes(BANK) ? `<option disabled>──────</option>${option(BANK)}` : '';
  return `
    <div class="datebar">
      <button class="btn ghost" data-action="day" data-day="${esc(dated[pos + 1] ?? '')}" ${inBank || pos >= dated.length - 1 ? 'disabled' : ''} aria-label="Older day">‹</button>
      <select id="quiz-day" aria-label="Quiz day">${dated.map(option).join('')}${bank}</select>
      <button class="btn ghost" data-action="day" data-day="${esc(dated[pos - 1] ?? '')}" ${inBank || pos <= 0 ? 'disabled' : ''} aria-label="Newer day">›</button>
    </div>`;
}

function scoreBar({ correct, answered, total }) {
  const box = (value, of, label) =>
    `<div class="scorebox"><b>${value}${of != null ? `<small>/${of}</small>` : ''}</b><span>${label}</span></div>`;
  return `
    <div class="scorebar">
      ${box(correct, total, 'correct')}
      ${box(answered, total, 'answered')}
      ${answered < total ? box(total - answered, null, 'left') : ''}
    </div>`;
}

function lessons() {
  const html = state.tracks
    .map(({ id, label }) => {
      const day = state.quiz[id].days.find((d) => d.date === view.date && d.lesson);
      if (!day) return '';
      const code = day.lesson_code ? `<pre><code>${esc(day.lesson_code)}</code></pre>` : '';
      return `
        <details class="lesson-mini" id="lesson-${id}">
          <summary><span class="badge">${esc(label)}</span> ${esc(day.title || 'Lesson')}</summary>
          <div class="body">${esc(day.lesson)}${code}</div>
        </details>`;
    })
    .join('');
  return html ? `<section class="card lessons">${html}</section>` : '';
}

function stepDot(item, i) {
  const p = pickOf(item);
  const result = p == null ? '' : p === item.q.answer ? 'ok' : 'bad';
  return `<button data-index="${i}" class="${i === view.index ? 'cur' : ''} ${result}" aria-label="Question ${i + 1}" title="${esc(item.q.area)}"></button>`;
}

function question(item) {
  const { q } = item;
  const p = pickOf(item);
  const answered = p != null;

  const options = q.options
    .map((text, i) => {
      let cls = '';
      let tag = '';
      if (answered) {
        if (i === q.answer) [cls, tag] = ['ok', 'Correct'];
        else if (i === p) [cls, tag] = ['bad', 'Your pick'];
        if (i === q.trap && i !== q.answer) [cls, tag] = [`${cls} trap`, i === p ? 'Your pick · the trap' : 'The trap'];
      }
      return `
        <button class="opt ${cls}" data-option="${i}" ${answered ? 'disabled' : ''}>
          <span class="k">${LETTERS[i]}</span>
          <span class="t">${esc(text)}${tag ? `<span class="tag">${tag}</span>` : ''}</span>
        </button>`;
    })
    .join('');

  return `
    <p class="qtext">${esc(q.prompt)}</p>
    ${q.code ? `<pre><code>${esc(q.code)}</code></pre>` : ''}
    <div class="opts">${options}</div>
    ${answered ? explanation(item, p) : ''}`;
}

function explanation(item, p) {
  const { q } = item;
  const notes = q.option_notes
    ? `<ul class="notes">${q.option_notes
        .map(
          (note, i) =>
            `<li class="${i === q.answer ? 'right' : ''}"><b>${LETTERS[i]}</b><span>${esc(note)}</span></li>`,
        )
        .join('')}</ul>`
    : '';
  const links = (q.learn ?? []).map(
    (l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title)} ↗</a>`,
  );
  if (item.day.lesson)
    links.push(`<button class="btn ghost small link-btn" data-lesson="${item.track}">Review today's lesson</button>`);

  return `
    <div class="explain">
      <h3>${p === q.answer ? 'Correct.' : `The answer is ${LETTERS[q.answer]}.`}</h3>
      <div>${esc(q.why)}</div>
      ${q.explain ? `<p class="pre-wrap">${esc(q.explain)}</p>` : ''}
      ${notes}
      ${links.length ? `<div class="learn"><span class="small muted">Learn more</span>${links.join('')}</div>` : ''}
    </div>`;
}

function finished(items) {
  const { correct, answered, total } = score(items);
  if (answered < total) return '';
  const inBank = view.date === BANK;
  const more =
    view.dates.includes(BANK) && !inBank
      ? `<button class="btn" data-action="day" data-day="${BANK}">More questions</button>`
      : '';
  return `
    <div class="donebox">
      <b>${inBank ? 'Extra practice finished' : 'Set finished'}: ${correct} of ${total}</b>
      <span class="grow"></span>
      ${more}
      <button class="btn" data-action="ask-more">Ask Claude for more</button>
      <span class="small muted" id="more-message" style="flex-basis:100%"></span>
    </div>`;
}

/** On the last question, offer the next day (or the previous one when this is the newest). */
function dayButton() {
  if (view.date === BANK) return '<button class="btn primary" disabled>Next →</button>';
  const pos = view.dates.indexOf(view.date);
  const newer = view.dates[pos - 1];
  const older = view.dates.filter((d) => d !== BANK)[pos + 1];
  if (newer)
    return `<button class="btn primary" data-action="day" data-day="${esc(newer)}">Next day: ${esc(formatDay(newer))} →</button>`;
  if (older)
    return `<button class="btn" data-action="day" data-day="${esc(older)}">Previous day: ${esc(formatDay(older))} →</button>`;
  return '<button class="btn primary" disabled>Next →</button>';
}

function accuracy() {
  if (!state.stats.length)
    return '<aside class="card card-b small muted">Your accuracy by area shows up here once you answer a few.</aside>';
  const rows = each(state.stats, (s) => {
    const pct = percent(s.ok, s.n);
    return `<div class="acc"><span>${esc(s.area)}</span><span class="small muted">${s.ok}/${s.n}</span>${progress(pct, pct >= 70)}</div>`;
  });
  return `<aside class="card"><div class="card-h"><h2>Accuracy by area</h2></div><div class="card-b">${rows}</div></aside>`;
}
