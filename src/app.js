import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { openDatabase, copyDatabase } from './db.js';
import { HttpError, readCSV, readJSON } from './files.js';
import { TRACKS, createQuiz } from './quiz.js';
import { createControls } from './controls.js';
import { createEvents } from './events.js';
import { createResumes } from './resumes.js';
import { createSnapshots } from './snapshots.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};
const MAX_BODY = 1_000_000;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > MAX_BODY) reject(new HttpError(413, 'Request body too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new HttpError(400, 'Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

/**
 * Build the job hub HTTP server.
 * Returns the (not yet listening) server plus hooks the entry point uses.
 */
export function createApp({ dataDir, stateDir, publicDir }) {
  const db = openDatabase(stateDir);
  const applications = () => readCSV(path.join(dataDir, 'applications.csv'));
  const quiz = createQuiz(db, dataDir);
  const controls = createControls(db, dataDir);
  const events = createEvents(dataDir);
  const resumes = createResumes(dataDir, applications);
  const snapshots = createSnapshots(db, dataDir);

  /** JSON API. Handlers get (url, req) and return the response body. */
  const api = {
    'GET /api/tracks': () => TRACKS.map(({ id, label }) => ({ id, label })),
    'GET /api/quiz': (url) => {
      const track = url.searchParams.get('track');
      return { days: quiz.days(track), answers: quiz.answers(track) };
    },
    'GET /api/quiz/stats': () => quiz.stats(),
    'POST /api/quiz/answer': async (url, req) => quiz.answer(await readBody(req)),
    'POST /api/quiz/more': async (url, req) => quiz.requestMore((await readBody(req)).track),

    'GET /api/applications': () => ({
      applications: applications(),
      outreach: readCSV(path.join(dataDir, 'outreach.csv')),
    }),

    'GET /api/events': () => events.list(),
    'POST /api/events': async (url, req) => events.add(await readBody(req)),
    'DELETE /api/events': (url) => events.remove(url.searchParams.get('id')),

    'GET /api/controls': () => ({ controls: controls.read(), history: controls.history() }),
    'POST /api/controls': async (url, req) => ({ controls: controls.update(await readBody(req)) }),

    'GET /api/resumes': () => ({ resumes: resumes.list(), labels: resumes.labels() }),
    'GET /api/rules': () => readJSON(path.join(dataDir, 'rules.json'), { sections: [] }),
    'GET /api/insights': () => readJSON(path.join(dataDir, 'insights.json'), null),

    'GET /api/safety': () => snapshots.status(),
    'POST /api/safety/clear': () => {
      snapshots.clearAlert();
      return { ok: true };
    },
  };

  function serveResume(url, res) {
    const file = resumes.find(url.searchParams.get('path'));
    if (!file) return send(res, 404, 'Not found', 'text/plain');
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${file.name.replace(/"/g, '')}"`,
    });
    res.end(resumes.read(file));
  }

  /** Consistent copy of hub.db, for backups or syncing to another machine. */
  function serveDatabase(res) {
    const tmp = path.join(stateDir, 'hub-export.db');
    fs.rmSync(tmp, { force: true });
    copyDatabase(db, tmp);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
    res.end(fs.readFileSync(tmp));
  }

  function serveStatic(url, res) {
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
    const file = path.resolve(publicDir, rel);
    if (!file.startsWith(publicDir + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      return send(res, 404, 'Not found', 'text/plain');
    }
    send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] ?? 'application/octet-stream');
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      const handler = api[`${req.method} ${url.pathname}`];
      if (handler) return send(res, 200, await handler(url, req));
      if (req.method !== 'GET') return send(res, 404, { error: 'Not found' });
      if (url.pathname === '/resume') return serveResume(url, res);
      if (url.pathname === '/export/hub.db') return serveDatabase(res);
      return serveStatic(url, res);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      send(res, status, { error: status === 500 ? 'Internal error' : err.message });
    }
  });

  return {
    server,
    snapshot: snapshots.take,
    close: () => new Promise((resolve) => server.close(() => (db.close(), resolve()))),
  };
}
