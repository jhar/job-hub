import path from 'node:path';
import { readJSON, writeJSON } from './files.js';

export const MODES = ['full throttle', 'normal', 'pause'];

export const DEFAULT_CONTROLS = {
  mode: 'normal',
  daily_target: 10,
  lanes: {
    linkedin_easy_apply: true,
    local_hybrid: true,
    small_company_ats: true,
    agency_w2: true,
    big_brands: true,
    company_boards: true,
    other_sources: true,
  },
  blocked_companies: [],
  blocked_tech: [],
  priority_companies: [],
  notes_for_claude: '',
  updated_at: null,
};

const LIST_FIELDS = ['blocked_companies', 'blocked_tech', 'priority_companies'];
const cleanList = (value) =>
  value
    .map((s) => String(s).trim())
    .filter(Boolean)
    .slice(0, 500);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/** controls.json holds the settings from the Rules page. Claude reads it before every run. */
export function createControls(db, dataDir) {
  const file = path.join(dataDir, 'controls.json');

  function read() {
    const saved = readJSON(file, {});
    return { ...DEFAULT_CONTROLS, ...saved, lanes: { ...DEFAULT_CONTROLS.lanes, ...saved.lanes } };
  }

  function update(input) {
    const current = read();
    const next = {
      ...current,
      mode: MODES.includes(input.mode) ? input.mode : current.mode,
      daily_target: clamp(parseInt(input.daily_target ?? current.daily_target, 10) || 0, 0, 200),
      lanes: Object.fromEntries(
        Object.keys(DEFAULT_CONTROLS.lanes).map((k) => [k, input.lanes ? Boolean(input.lanes[k]) : current.lanes[k]]),
      ),
      notes_for_claude:
        typeof input.notes_for_claude === 'string' ? input.notes_for_claude.slice(0, 5000) : current.notes_for_claude,
      updated_at: new Date().toISOString(),
    };
    for (const key of LIST_FIELDS) if (Array.isArray(input[key])) next[key] = cleanList(input[key]);

    writeJSON(file, next);
    db.prepare('INSERT INTO controls_log (controls) VALUES (?)').run(JSON.stringify(next));
    return next;
  }

  const history = () => db.prepare('SELECT changed_at, controls FROM controls_log ORDER BY id DESC LIMIT 10').all();

  return { read, update, history };
}
