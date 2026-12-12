import { api } from '../lib/api.js';
import { $, $$, card, esc, mount, pageHead, segmented } from '../lib/dom.js';
import { formatDateTime } from '../lib/dates.js';
import { loadControls, state } from '../state.js';

const MODES = [
  ['full throttle', 'Full throttle'],
  ['normal', 'Normal'],
  ['pause', 'Pause'],
];

const LANES = {
  linkedin_easy_apply: 'LinkedIn Easy Apply',
  local_hybrid: 'Local hybrid or onsite roles',
  small_company_ats: 'Small companies on Ashby, Greenhouse, Lever',
  agency_w2: 'Agencies (W2 or contract)',
  big_brands: 'Big-brand scaleups',
  company_boards: 'Direct company job boards (Ashby, Greenhouse, Lever)',
  other_sources: 'Everything else (aggregators, search, new sources)',
};

let rules = null;

/** "How Claude works": Claude's rules (rules.json) plus the editable controls (controls.json). */
export async function render(message = '') {
  await loadControls();
  rules ??= await api.get('/api/rules');
  draw(message);
}

export function onClick(target) {
  const { mode, add, remove, index } = target.dataset;
  if (mode) {
    collectForm();
    state.controls.mode = mode;
    $$('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  } else if (add) {
    collectForm();
    const value = $(`#add-${add}`).value.trim();
    if (value) {
      state.controls[add].push(value);
      save();
    }
  } else if (remove) {
    collectForm();
    state.controls[remove].splice(Number(index), 1);
    save();
  }
}

function draw(message) {
  const c = state.controls;
  const ruleCards = (rules.sections ?? []).map((s) =>
    card(s.title, `<ul class="rules">${s.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`),
  );

  mount(`
    ${pageHead('How Claude works', `The rules every job-search run follows. Right now: <b>${esc(c.mode)}</b>, at least ${c.daily_target} applications a weekday.`)}
    <form id="controls-form">
      <div class="grid g2">
        ${ruleCards.join('')}
        ${card('Never apply to', tagList('blocked_companies', 'Company name'), `<span class="small muted">${c.blocked_companies.length}</span>`)}
        ${card('Skip roles that need', tagList('blocked_tech', 'Tech or role type'), `<span class="small muted">${c.blocked_tech.length}</span>`)}
        ${card('Go after first', `<p class="small muted" style="margin:0 0 8px">Worth applying to even through long application portals.</p>${tagList('priority_companies', 'Company name')}`)}
        ${card('Notes for Claude', `<textarea name="notes_for_claude" rows="6" aria-label="Notes for Claude" placeholder="Anything the job search should do differently, e.g. focus on edtech this week.">${esc(c.notes_for_claude)}</textarea>`)}
      </div>
      <details class="fold">
        <summary>Pace and sources</summary>
        <div class="grid g2">${card('Pace', pace(c))}${card('Sources', sources(c))}</div>
      </details>
      <div class="savebar">
        <button class="btn primary">Save changes</button>
        ${message ? `<span class="toast">${esc(message)}</span>` : ''}
        <span class="small muted">Last saved ${c.updated_at ? formatDateTime(c.updated_at) : 'never'}</span>
      </div>
    </form>`);

  $('#controls-form').addEventListener('submit', (event) => {
    event.preventDefault();
    collectForm();
    save();
  });
}

function tagList(field, placeholder) {
  const tags = state.controls[field]
    .map(
      (value, i) =>
        `<span class="tagx">${esc(value)}<button type="button" data-remove="${field}" data-index="${i}" aria-label="Remove ${esc(value)}">×</button></span>`,
    )
    .join('');
  return `
    <div class="tags">${tags || '<span class="small muted">None yet</span>'}</div>
    <div class="inline">
      <input id="add-${field}" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}">
      <button class="btn" type="button" data-add="${field}">Add</button>
    </div>`;
}

const pace = (c) => `
  <div class="field">
    <span class="lab">Mode</span>
    ${segmented('mode', MODES, c.mode, 'Mode')}
    <div class="hint">Pause stops all new applications until you switch it back.</div>
  </div>
  <div class="field">
    <label for="daily-target">Minimum applications per weekday</label>
    <input id="daily-target" name="daily_target" type="number" min="0" max="200" value="${c.daily_target}" style="width:110px">
    <div class="hint">A floor, not a cap.</div>
  </div>`;

const sources = (c) => `
  <div class="hint" style="margin:0 0 8px">All on means search everywhere. Turning one off only stops that source.</div>
  ${Object.entries(LANES)
    .map(
      ([key, label]) =>
        `<label class="check"><input type="checkbox" name="lane" value="${key}" ${c.lanes[key] ? 'checked' : ''}>${esc(label)}</label>`,
    )
    .join('')}`;

/** Copy unsaved form values into state before any re-render. */
function collectForm() {
  const form = $('#controls-form');
  const c = state.controls;
  c.daily_target = Number(form.daily_target.value);
  c.notes_for_claude = form.notes_for_claude.value;
  c.lanes = Object.fromEntries(
    Object.keys(LANES).map((k) => [k, form.querySelector(`[name=lane][value=${k}]`).checked]),
  );
}

async function save() {
  try {
    state.controls = (await api.post('/api/controls', state.controls)).controls;
    draw('Saved');
  } catch {
    draw('Save failed. Is the server running?');
  }
}
