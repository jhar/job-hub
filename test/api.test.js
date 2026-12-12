import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let app;
let base;
let dataDir;

before(async () => {
  // Work on a throwaway copy of the example data.
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'job-hub-'));
  fs.cpSync(path.join(ROOT, 'example'), dataDir, { recursive: true });
  app = createApp({ dataDir, stateDir: path.join(dataDir, '.hub'), publicDir: path.join(ROOT, 'public') });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${app.server.address().port}`;
});

after(async () => {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const get = (p) => fetch(base + p).then((r) => r.json());
const post = (p, body) =>
  fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('serves the app shell and static assets', async () => {
  const html = await fetch(base + '/').then((r) => r.text());
  assert.match(html, /<title>Job hub<\/title>/);
  assert.equal((await fetch(base + '/js/main.js')).status, 200);
  assert.equal((await fetch(base + '/../package.json')).status, 404);
});

test('lists applications from the CSV', async () => {
  const { applications } = await get('/api/applications');
  assert.ok(applications.length > 0);
  assert.ok('company' in applications[0]);
});

test('records a quiz answer and reports it', async () => {
  const { days } = await get('/api/quiz?track=dev');
  const day = days[0];
  const res = await post('/api/quiz/answer', { track: 'dev', date: day.date, q: 0, pick: day.questions[0].answer });
  assert.deepEqual(await res.json(), { ok: true, correct: true });

  const { answers } = await get('/api/quiz?track=dev');
  assert.ok(answers.some((a) => a.quiz_date === day.date && a.q === 0));
  assert.ok((await get('/api/quiz/stats')).length > 0);
});

test('rejects an answer to an unknown question', async () => {
  const res = await post('/api/quiz/answer', { track: 'dev', date: '1999-01-01', q: 0, pick: 0 });
  assert.equal(res.status, 400);
});

test('adds and removes an event', async () => {
  const events = await post('/api/events', { date: '2030-01-02', title: 'Test call' }).then((r) => r.json());
  const added = events.find((e) => e.title === 'Test call');
  assert.ok(added);
  const after = await fetch(`${base}/api/events?id=${added.id}`, { method: 'DELETE' }).then((r) => r.json());
  assert.ok(!after.some((e) => e.id === added.id));
});

test('saves controls and clamps invalid values', async () => {
  const { controls } = await post('/api/controls', {
    mode: 'pause',
    daily_target: 9999,
    blocked_companies: [' X ', ''],
  }).then((r) => r.json());
  assert.equal(controls.mode, 'pause');
  assert.equal(controls.daily_target, 200);
  assert.deepEqual(controls.blocked_companies, ['X']);
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'controls.json'), 'utf8'));
  assert.equal(saved.mode, 'pause');
});

test('snapshots raise an alert when records shrink', async () => {
  app.snapshot(new Date('2030-01-01T10:00:00Z'));
  const csv = path.join(dataDir, 'applications.csv');
  const lines = fs.readFileSync(csv, 'utf8').trim().split('\n');
  fs.writeFileSync(csv, lines.slice(0, -1).join('\n') + '\n');
  app.snapshot(new Date('2030-01-01T11:00:00Z'));
  const { alert } = await get('/api/safety');
  assert.ok(alert?.drops.some((d) => d.startsWith('applications')));
});
