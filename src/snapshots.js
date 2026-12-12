import fs from 'node:fs';
import path from 'node:path';
import { readCSV, readJSON, writeJSON } from './files.js';
import { copyDatabase } from './db.js';

/** Files copied into every snapshot, when they exist. */
const FILES = [
  'applications.csv',
  'outreach.csv',
  'events.json',
  'controls.json',
  'quiz/quizzes.json',
  'quiz/python.json',
  'quiz/certs.json',
  'quiz/dsa.json',
  'quiz/bank-dev.json',
  'quiz/bank-python.json',
  'quiz/bank-certs.json',
  'quiz/bank-dsa.json',
];
const STAMP = /^\d{4}-\d{2}-\d{2}-\d{4}$/;
const DAY_MS = 86_400_000;

/**
 * Hourly snapshots of your records into backups/hub/<YYYY-MM-DD-HHMM>/.
 *
 * If a record count drops compared with the last good snapshot (say, a script truncated
 * applications.csv), an alert is raised and shown on the Today page, and old snapshots are
 * kept until you clear it. Otherwise snapshots are pruned: everything from the last 3 days,
 * then one a day for 90 days.
 */
export function createSnapshots(db, dataDir) {
  const root = path.join(dataDir, 'backups', 'hub');
  const alertFile = path.join(root, 'ALERT.json');
  const lastGoodFile = path.join(root, 'last-good.json');

  const counts = () => ({
    applications: readCSV(path.join(dataDir, 'applications.csv')).length,
    outreach: readCSV(path.join(dataDir, 'outreach.csv')).length,
    answers: db.prepare('SELECT COUNT(*) AS n FROM answers').get().n,
  });

  function take(now = new Date()) {
    const stamp = now.toISOString().slice(0, 16).replace('T', '-').replace(':', '');
    const dir = path.join(root, stamp);
    if (fs.existsSync(dir)) return; // never overwrite a snapshot

    const current = counts();
    const lastGood = readJSON(lastGoodFile, null);
    const drops = lastGood
      ? Object.keys(current)
          .filter((k) => lastGood.counts[k] != null && current[k] < lastGood.counts[k])
          .map((k) => `${k}: ${lastGood.counts[k]} -> ${current[k]}`)
      : [];

    fs.mkdirSync(dir, { recursive: true });
    for (const rel of FILES) {
      const src = path.join(dataDir, rel);
      if (!fs.existsSync(src)) continue;
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.copyFileSync(src, path.join(dir, rel));
    }
    copyDatabase(db, path.join(dir, 'hub.db'));
    writeJSON(path.join(dir, 'counts.json'), current);

    if (drops.length) {
      const previous = readJSON(alertFile, null);
      writeJSON(alertFile, {
        since: previous?.since ?? now.toISOString(),
        detected: now.toISOString(),
        drops,
        last_good: lastGood.stamp,
      });
    } else if (!fs.existsSync(alertFile)) {
      writeJSON(lastGoodFile, { stamp, counts: current });
      prune(now);
    }
  }

  function prune(now) {
    const keptDays = new Set();
    const stamps = fs
      .readdirSync(root)
      .filter((d) => STAMP.test(d))
      .sort()
      .reverse();
    for (const stamp of stamps) {
      const day = stamp.slice(0, 10);
      const age = (now - new Date(`${day}T00:00:00Z`)) / DAY_MS;
      if (age <= 3) continue;
      if (age > 90 || keptDays.has(day)) fs.rmSync(path.join(root, stamp), { recursive: true, force: true });
      else keptDays.add(day);
    }
  }

  /** Call when a drop was intended (e.g. merging duplicate rows): resets the baseline. */
  function clearAlert() {
    fs.rmSync(alertFile, { force: true });
    fs.rmSync(lastGoodFile, { force: true });
    take();
  }

  const status = () => ({ alert: readJSON(alertFile, null), last_good: readJSON(lastGoodFile, null) });

  function safeTake(now) {
    try {
      take(now);
    } catch (err) {
      console.error('snapshot failed:', err);
    }
  }

  return { take: safeTake, clearAlert, status };
}
