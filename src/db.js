import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS answers (
  quiz_date   TEXT    NOT NULL,              -- "YYYY-MM-DD" or "bank", prefixed by track (see quiz.js)
  q           INTEGER NOT NULL,              -- question index within that day
  pick        INTEGER NOT NULL,              -- 0-3
  correct     INTEGER NOT NULL,              -- 1 or 0
  area        TEXT,
  answered_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (quiz_date, q)
);
CREATE TABLE IF NOT EXISTS controls_log (
  id         INTEGER PRIMARY KEY,
  changed_at TEXT NOT NULL DEFAULT (datetime('now')),
  controls   TEXT NOT NULL
);`;

/** Open (or create) the hub database in `dir`. */
export function openDatabase(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'hub.db'));
  db.exec(SCHEMA);
  return db;
}

/** Write a consistent copy of the database to `file`. */
export function copyDatabase(db, file) {
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
}
