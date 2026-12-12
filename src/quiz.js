import path from 'node:path';
import { HttpError, readJSON, writeJSON } from './files.js';

/**
 * Quiz tracks. Each track's days live in quiz/<file>, and an optional
 * quiz/bank-<id>.json holds extra questions served as a pseudo-day named "bank".
 * Answers share one table; every track except the first prefixes its dates.
 */
export const TRACKS = [
  { id: 'dev', label: 'Dev quiz', file: 'quizzes.json', prefix: '' },
  { id: 'python', label: 'Python', file: 'python.json', prefix: 'py:' },
  { id: 'certs', label: 'Certs & AI', file: 'certs.json', prefix: 'certs:' },
  { id: 'dsa', label: 'DSA & CS', file: 'dsa.json', prefix: 'dsa:' },
];

const trackById = (id) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];

export function createQuiz(db, dataDir) {
  const quizDir = path.join(dataDir, 'quiz');

  function days(trackId) {
    const track = trackById(trackId);
    const list = readJSON(path.join(quizDir, track.file), []);
    const bank = readJSON(path.join(quizDir, `bank-${track.id}.json`), []);
    return bank.length ? [...list, { date: 'bank', title: 'Extra practice', questions: bank }] : list;
  }

  function answers(trackId) {
    const track = trackById(trackId);
    const otherPrefixes = TRACKS.map((t) => t.prefix).filter(Boolean);
    const belongs = (date) =>
      track.prefix ? date.startsWith(track.prefix) : !otherPrefixes.some((p) => date.startsWith(p));
    return db
      .prepare('SELECT quiz_date, q, pick, correct FROM answers')
      .all()
      .filter((a) => belongs(a.quiz_date))
      .map((a) => ({ ...a, quiz_date: a.quiz_date.slice(track.prefix.length) }));
  }

  function answer({ track: trackId, date, q, pick }) {
    const track = trackById(trackId);
    const question = days(track.id).find((d) => d.date === date)?.questions?.[q];
    if (!question || ![0, 1, 2, 3].includes(pick)) throw new HttpError(400, 'Unknown question or invalid pick');
    const correct = pick === question.answer;
    db.prepare(
      `INSERT INTO answers (quiz_date, q, pick, correct, area) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (quiz_date, q) DO UPDATE
       SET pick = excluded.pick, correct = excluded.correct, answered_at = datetime('now')`,
    ).run(track.prefix + date, q, pick, correct ? 1 : 0, question.area ?? track.label);
    return { ok: true, correct };
  }

  const stats = () =>
    db
      .prepare(
        `SELECT area, COUNT(*) AS n, SUM(correct) AS ok FROM answers
         GROUP BY area ORDER BY 1.0 * SUM(correct) / COUNT(*)`,
      )
      .all();

  /** Record an "ask Claude for more questions" request in quiz/requests.json. */
  function requestMore(trackId) {
    const file = path.join(quizDir, 'requests.json');
    const list = readJSON(file, []);
    list.push({ track: trackById(trackId).id, requested_at: new Date().toISOString(), done: false });
    writeJSON(file, list);
    return { ok: true, pending: list.filter((r) => !r.done).length };
  }

  return { days, answers, answer, stats, requestMore };
}
