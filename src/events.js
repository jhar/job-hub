import path from 'node:path';
import { HttpError, readJSON, writeJSON } from './files.js';

const text = (value, max) =>
  String(value ?? '')
    .trim()
    .slice(0, max);

/** events.json: upcoming calls and interviews, kept sorted by date and time. */
export function createEvents(dataDir) {
  const file = path.join(dataDir, 'events.json');
  const list = () => readJSON(file, []);

  function save(events) {
    events.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    writeJSON(file, events);
    return events;
  }

  function add(input) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? '') || !text(input.title, 200)) {
      throw new HttpError(400, 'date (YYYY-MM-DD) and title are required');
    }
    return save([
      ...list(),
      {
        id: Date.now().toString(36),
        date: input.date,
        time: text(input.time, 10),
        title: text(input.title, 200),
        company: text(input.company, 100),
        kind: text(input.kind, 30) || 'call',
        notes: text(input.notes, 1000),
        added_by: 'app',
      },
    ]);
  }

  const remove = (id) => save(list().filter((e) => e.id !== id));

  return { list, add, remove };
}
