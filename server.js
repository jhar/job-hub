// Job hub: daily quiz + job-search tracker + controls for a Claude-driven job search.
// Plain Node (24+), built-in SQLite, no npm dependencies.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PORT = +process.env.PORT || 4300;
const HOST = process.env.HOST || '127.0.0.1'; // set HOST=0.0.0.0 to reach it from other devices (there is no login)
const JS = path.resolve(process.env.JOB_SEARCH_DIR || path.join(__dirname, 'example')); // your job-search data folder
const DATA = process.env.HUB_DATA_DIR || path.join(JS, '.hub'); // hub.db lives here
fs.mkdirSync(DATA, { recursive: true });

const db = new DatabaseSync(path.join(DATA, 'hub.db'));
db.exec(`
CREATE TABLE IF NOT EXISTS answers (
  quiz_date TEXT NOT NULL, q INTEGER NOT NULL, pick INTEGER NOT NULL,
  correct INTEGER NOT NULL, area TEXT, answered_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (quiz_date, q));
CREATE TABLE IF NOT EXISTS responses (
  id INTEGER PRIMARY KEY, prompt_id TEXT NOT NULL, kind TEXT NOT NULL, answer TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS controls_log (
  id INTEGER PRIMARY KEY, changed_at TEXT NOT NULL DEFAULT (datetime('now')), controls TEXT NOT NULL);
`);

const CONTROLS = path.join(JS, 'controls.json');
const PRACTICE = path.join(JS, 'practice');
const EVENTS = path.join(JS, 'events.json'); // upcoming interviews and calls; Claude's inbox watch adds to it too
// Claude works on files, not on this server, so written answers are mirrored to practice/responses.json,
// and Claude writes its grades to practice/grades.json, which this server reads back.
function exportResponses() {
  const rows = db.prepare('SELECT id, prompt_id, kind, answer, created_at FROM responses ORDER BY id').all();
  fs.mkdirSync(PRACTICE, { recursive: true });
  fs.writeFileSync(path.join(PRACTICE, 'responses.json.tmp'), JSON.stringify(rows, null, 1));
  fs.renameSync(path.join(PRACTICE, 'responses.json.tmp'), path.join(PRACTICE, 'responses.json'));
}
const DEFAULT_CONTROLS = {
  mode: 'normal',            // full throttle | normal | pause
  daily_target: 10,
  lanes: { linkedin_easy_apply: true, local_hybrid: true, small_company_ats: true, agency_w2: true, big_brands: true, company_boards: true, other_sources: true },
  blocked_companies: [],
  blocked_tech: [],
  priority_companies: [],
  notes_for_claude: '',
  updated_at: null,
};


// ---------- resumes ----------
const RESUME_DIRS = ['', 'resumes']; // PDFs in the data folder root or its resumes/ subfolder
function listResumes() {
  const out = [];
  for (const d of RESUME_DIRS) {
    let names = []; try { names = fs.readdirSync(path.join(JS, d)); } catch { continue; }
    for (const n of names) if (/\.pdf$/i.test(n)) {
      const rel = d ? `${d}/${n}` : n, st = fs.statSync(path.join(JS, rel));
      out.push({ path: rel, name: n, size: st.size, modified: st.mtime.toISOString() });
    }
  }
  const apps = readCSV('applications.csv');
  for (const r of out) {
    const base = r.name.replace(/\.pdf$/i, ''), short = base.split('-').pop();
    const used = apps.filter(a => { const v = (a.resume || '').split('/').pop().replace(/\.pdf$/i, ''); return v && (v === base || v === short); });
    r.uses = used.length;
    r.last_used = used.map(a => a.applied_at).filter(x => /^\d{4}-\d{2}-\d{2}/.test(x)).sort().pop() || null;
  }
  return out;
}


// ---------- record safety: automatic snapshots + shrink guard ----------
// Every hour (and at startup) copy the job-search records into backups/hub/<stamp>/.
// If applications.csv or outreach.csv loses rows, or hub.db loses answers, compared with the
// last good snapshot, raise an alert (shown on Today) and keep every older snapshot until it's cleared.
const SNAP_DIR = path.join(JS, 'backups', 'hub');
const SNAP_FILES = ['applications.csv', 'outreach.csv', 'events.json', 'controls.json', 'profile.md', 'shortlist.md',
  'practice/prompts.json', 'practice/grades.json', 'practice/responses.json',
  'quiz/quizzes.json', 'quiz/python.json', 'quiz/certs.json', 'quiz/dsa.json', 'quiz/history.md',
  'quiz/bank-dev.json', 'quiz/bank-python.json', 'quiz/bank-certs.json', 'quiz/bank-dsa.json'];
const ALERT = path.join(SNAP_DIR, 'ALERT.json');
const countRows = f => { try { return readCSV(f).length; } catch { return null; } };
function snapshot() {
  try {
    fs.mkdirSync(SNAP_DIR, { recursive: true });
    const now = new Date(), stamp = now.toISOString().slice(0, 16).replace('T', '-').replace(':', '') ; // YYYY-MM-DD-HHMM, never reused
    const counts = { applications: countRows('applications.csv'), outreach: countRows('outreach.csv'),
      answers: db.prepare('SELECT COUNT(*) AS n FROM answers').get().n,
      responses: db.prepare('SELECT COUNT(*) AS n FROM responses').get().n };
    const lastGood = readJSON(path.join(SNAP_DIR, 'last-good.json'), null);
    const drops = [];
    if (lastGood) for (const k of Object.keys(counts))
      if (counts[k] != null && lastGood.counts[k] != null && counts[k] < lastGood.counts[k])
        drops.push(`${k}: ${lastGood.counts[k]} -> ${counts[k]}`);
    const dir = path.join(SNAP_DIR, stamp);
    if (fs.existsSync(dir)) return; // never overwrite an existing snapshot
    fs.mkdirSync(dir, { recursive: true });
    for (const f of SNAP_FILES) {
      const src = path.join(JS, f);
      if (fs.existsSync(src)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.copyFileSync(src, path.join(dir, f)); }
    }
    const dbCopy = path.join(dir, 'hub.db');
    if (!fs.existsSync(dbCopy)) db.exec(`VACUUM INTO '${dbCopy.replace(/'/g, "''")}'`);
    fs.writeFileSync(path.join(dir, 'counts.json'), JSON.stringify(counts));
    if (drops.length) {
      const prev = readJSON(ALERT, null);
      fs.writeFileSync(ALERT, JSON.stringify({ since: prev?.since || now.toISOString(), detected: now.toISOString(), drops, last_good: lastGood.stamp }, null, 1));
    } else if (!fs.existsSync(ALERT)) {
      fs.writeFileSync(path.join(SNAP_DIR, 'last-good.json'), JSON.stringify({ stamp, counts }));
    }
    // prune only when there's no alert: keep everything from the last 3 days, then one per day for 90 days
    if (!fs.existsSync(ALERT)) {
      const dirs = fs.readdirSync(SNAP_DIR).filter(d => /^\d{4}-\d{2}-\d{2}-\d{4}$/.test(d)).sort();
      const seenDay = new Set();
      for (const d of dirs.reverse()) {
        const day = d.slice(0, 10), age = (now - new Date(day + 'T00:00:00Z')) / 864e5;
        if (age <= 3) continue;
        if (age > 90 || seenDay.has(day)) fs.rmSync(path.join(SNAP_DIR, d), { recursive: true, force: true });
        else seenDay.add(day);
      }
    }
  } catch (e) { console.error('snapshot failed', e); }
}
setTimeout(snapshot, 5000); setInterval(snapshot, 60 * 60 * 1000);

// ---------- helpers ----------
function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f); f = ''; if (row.some(v => v !== '')) rows.push(row); row = [];
    } else f += c;
  }
  row.push(f); if (row.some(v => v !== '')) rows.push(row);
  const [head, ...body] = rows;
  return head ? body.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()]))) : [];
}
const readCSV = f => { try { return parseCSV(fs.readFileSync(path.join(JS, f), 'utf8')); } catch { return []; } };
const readJSON = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fb; } };
function readControls() {
  const c = readJSON(CONTROLS, {});
  return { ...DEFAULT_CONTROLS, ...c, lanes: { ...DEFAULT_CONTROLS.lanes, ...(c.lanes || {}) } };
}
// Two tracks: the daily dev quiz (quiz/quizzes.json) and the Python course (quiz/python.json).
// Python answers are stored with quiz_date "py:YYYY-MM-DD".
const TRACK_FILE = { dev: 'quizzes.json', python: 'python.json', certs: 'certs.json', dsa: 'dsa.json' };
const TRACK_PREFIX = { dev: '', python: 'py:', certs: 'certs:', dsa: 'dsa:' };
const trackOf = t => (TRACK_FILE[t] ? t : 'dev');
// Each track can also have quiz/bank-<track>.json: extra questions served as a "bank" day
// for when you want more. Claude tops banks up; the app asks for more via quiz/requests.json.
function quizzes(track = 'dev') {
  const t = trackOf(track);
  const days = readJSON(path.join(JS, 'quiz', TRACK_FILE[t]), []);
  const bank = readJSON(path.join(JS, 'quiz', `bank-${t}.json`), []);
  return bank.length ? [...days, { date: 'bank', title: 'Extra practice', questions: bank }] : days;
}
const qkey = (track, date) => TRACK_PREFIX[trackOf(track)] + date;
const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};
const body = req => new Promise((ok, bad) => {
  let s = ''; req.on('data', d => { s += d; if (s.length > 1e6) req.destroy(); });
  req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { bad(e); } });
});
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

// ---------- routes ----------
const routes = {
  'GET /api/quiz': req => {
    const track = trackOf(new URL(req.url, 'http://x').searchParams.get('track'));
    const pre = TRACK_PREFIX[track];
    const others = Object.values(TRACK_PREFIX).filter(Boolean);
    const answers = db.prepare('SELECT quiz_date, q, pick, correct FROM answers').all()
      .filter(a => pre ? a.quiz_date.startsWith(pre) : !others.some(p => a.quiz_date.startsWith(p)))
      .map(a => ({ ...a, quiz_date: a.quiz_date.slice(pre.length) }));
    return { days: quizzes(track), answers };
  },
  'POST /api/answer': async req => {
    const { date, q, pick, track = 'dev' } = await body(req);
    const day = quizzes(trackOf(track)).find(d => d.date === date);
    const question = day?.questions?.[q];
    if (!question || ![0, 1, 2, 3].includes(pick)) throw Object.assign(new Error('bad answer'), { code: 400 });
    db.prepare(`INSERT INTO answers (quiz_date, q, pick, correct, area) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (quiz_date, q) DO UPDATE SET pick = excluded.pick, correct = excluded.correct, answered_at = datetime('now')`)
      .run(qkey(track, date), q, pick, pick === question.answer ? 1 : 0, track === 'python' ? 'Python' : question.area);
    return { ok: true, correct: pick === question.answer };
  },
  'POST /api/more': async req => {
    const { track } = await body(req);
    const f = path.join(JS, 'quiz', 'requests.json');
    const list = readJSON(f, []);
    list.push({ track: trackOf(track), requested_at: new Date().toISOString(), done: false });
    fs.writeFileSync(f, JSON.stringify(list, null, 1));
    return { ok: true, pending: list.filter(r => !r.done).length };
  },
  'GET /api/quiz/stats': () => db.prepare(
    'SELECT area, COUNT(*) n, SUM(correct) AS ok FROM answers GROUP BY area ORDER BY (1.0*SUM(correct)/COUNT(*))').all(),
  'GET /api/practice': () => ({
    prompts: readJSON(path.join(PRACTICE, 'prompts.json'), []),
    responses: db.prepare('SELECT id, prompt_id, kind, answer, created_at FROM responses ORDER BY id DESC').all(),
    grades: readJSON(path.join(PRACTICE, 'grades.json'), {}),
  }),
  'POST /api/practice/answer': async req => {
    const { prompt_id, answer } = await body(req);
    const p = readJSON(path.join(PRACTICE, 'prompts.json'), []).find(x => x.id === prompt_id);
    if (!p || typeof answer !== 'string' || !answer.trim()) throw Object.assign(new Error('bad answer'), { code: 400 });
    const r = db.prepare('INSERT INTO responses (prompt_id, kind, answer) VALUES (?, ?, ?)').run(p.id, p.kind, answer.slice(0, 20000));
    exportResponses();
    return { ok: true, id: Number(r.lastInsertRowid) };
  },
  'GET /api/events': () => readJSON(EVENTS, []),
  'POST /api/events': async req => {
    const inc = await body(req);
    let ev = readJSON(EVENTS, []);
    if (inc.delete) ev = ev.filter(e => e.id !== inc.delete);
    else {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(inc.date || '') || !String(inc.title || '').trim()) throw Object.assign(new Error('date and title required'), { code: 400 });
      ev.push({ id: Date.now().toString(36), date: inc.date, time: String(inc.time || '').slice(0, 10), title: String(inc.title).slice(0, 200),
        company: String(inc.company || '').slice(0, 100), kind: String(inc.kind || 'call').slice(0, 30), notes: String(inc.notes || '').slice(0, 1000), added_by: 'app' });
    }
    ev.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    fs.writeFileSync(EVENTS + '.tmp', JSON.stringify(ev, null, 1)); fs.renameSync(EVENTS + '.tmp', EVENTS);
    return ev;
  },
  'GET /api/safety': () => ({ alert: readJSON(ALERT, null), last_good: readJSON(path.join(SNAP_DIR, 'last-good.json'), null) }),
  'POST /api/safety/clear': () => {
    try { fs.unlinkSync(ALERT); } catch {}
    try { fs.unlinkSync(path.join(SNAP_DIR, 'last-good.json')); } catch {}
    snapshot();
    return { ok: true };
  },
  'GET /api/resumes': () => ({ resumes: listResumes(), notes: readJSON(path.join(JS, 'resumes.json'), {}) }),
  'GET /api/apps': () => ({ apps: readCSV('applications.csv'), outreach: readCSV('outreach.csv') }),
  'GET /api/controls': () => ({ controls: readControls(), history: db.prepare('SELECT changed_at, controls FROM controls_log ORDER BY id DESC LIMIT 10').all() }),
  'POST /api/controls': async req => {
    const inc = await body(req);
    const c = readControls();
    const next = {
      mode: ['full throttle', 'normal', 'pause'].includes(inc.mode) ? inc.mode : c.mode,
      daily_target: Math.max(0, Math.min(200, parseInt(inc.daily_target ?? c.daily_target, 10) || 0)),
      lanes: Object.fromEntries(Object.keys(DEFAULT_CONTROLS.lanes).map(k => [k, inc.lanes ? !!inc.lanes[k] : c.lanes[k]])),
      blocked_companies: Array.isArray(inc.blocked_companies) ? inc.blocked_companies.map(String).map(s => s.trim()).filter(Boolean).slice(0, 500) : c.blocked_companies,
      blocked_tech: Array.isArray(inc.blocked_tech) ? inc.blocked_tech.map(String).map(s => s.trim()).filter(Boolean).slice(0, 500) : c.blocked_tech,
      priority_companies: Array.isArray(inc.priority_companies) ? inc.priority_companies.map(String).map(s => s.trim()).filter(Boolean).slice(0, 500) : c.priority_companies,
      notes_for_claude: typeof inc.notes_for_claude === 'string' ? inc.notes_for_claude.slice(0, 5000) : c.notes_for_claude,
      updated_at: new Date().toISOString(),
    };
    fs.writeFileSync(CONTROLS + '.tmp', JSON.stringify(next, null, 2));
    fs.renameSync(CONTROLS + '.tmp', CONTROLS);
    db.prepare('INSERT INTO controls_log (controls) VALUES (?)').run(JSON.stringify(next));
    return { controls: next };
  },
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const handler = routes[`${req.method} ${url.pathname}`];
  try {
    if (handler) return send(res, 200, await handler(req));
    if (req.method !== 'GET') return send(res, 404, { error: 'not found' });
    if (url.pathname === '/export/hub.db') { // consistent copy of the quiz database (handy for backups or syncing to another machine)
      const tmp = path.join(DATA, 'hub-export.db');
      try { fs.unlinkSync(tmp); } catch {}
      db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      return res.end(fs.readFileSync(tmp));
    }
    if (url.pathname === '/resume') {
      const r = listResumes().find(x => x.path === url.searchParams.get('path'));
      if (!r) return send(res, 404, 'Not found', 'text/plain');
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${r.name}"` });
      return res.end(fs.readFileSync(path.join(JS, r.path)));
    }
    if (['/rules.json', '/insights.json'].includes(url.pathname)) // written by Claude into your data folder
      return send(res, 200, readJSON(path.join(JS, url.pathname.slice(1)), {}));
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const file = path.join(__dirname, 'public', path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(path.join(__dirname, 'public')) || !fs.existsSync(file)) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] || 'application/octet-stream');
  } catch (e) {
    send(res, e.code === 400 ? 400 : 500, { error: e.message });
  }
}).listen(PORT, HOST, () => console.log(`job hub on http://${HOST}:${PORT}, data folder ${JS}`));
