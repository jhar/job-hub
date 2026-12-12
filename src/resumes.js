import fs from 'node:fs';
import path from 'node:path';
import { readJSON } from './files.js';

const RESUME_DIRS = ['', 'resumes'];
const basename = (p) =>
  p
    .split('/')
    .pop()
    .replace(/\.pdf$/i, '');

/** Resume PDFs in the data folder (root or resumes/), with how often each was sent. */
export function createResumes(dataDir, applications) {
  function list() {
    const files = RESUME_DIRS.flatMap((dir) => {
      let names = [];
      try {
        names = fs.readdirSync(path.join(dataDir, dir));
      } catch {
        return [];
      }
      return names
        .filter((n) => /\.pdf$/i.test(n))
        .map((name) => {
          const rel = dir ? `${dir}/${name}` : name;
          const stat = fs.statSync(path.join(dataDir, rel));
          return { path: rel, name, size: stat.size, modified: stat.mtime.toISOString() };
        });
    });

    const apps = applications();
    for (const file of files) {
      const base = basename(file.name);
      const uses = apps.filter((a) => a.resume && basename(a.resume) === base);
      file.uses = uses.length;
      file.last_used =
        uses
          .map((a) => a.applied_at)
          .filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d))
          .sort()
          .pop() ?? null;
    }
    return files;
  }

  const labels = () => readJSON(path.join(dataDir, 'resumes.json'), {});
  const find = (rel) => list().find((r) => r.path === rel);
  const read = (file) => fs.readFileSync(path.join(dataDir, file.path));

  return { list, labels, find, read };
}
