"""The ONLY way Claude (or any script) should write applications.csv / outreach.csv.

    import sys; sys.path.insert(0, '<job-hub>/tools'); from safe_csv import load, save
    rows, fields = load('applications.csv')
    rows.append({...})            # or edit rows in place
    save('applications.csv', rows, fields)

save() refuses to write if the new file would have fewer rows than the current one
(pass allow_drop=N to remove exactly N rows on purpose, e.g. merging duplicates).
It copies the current file to backups/ first and writes through a temp file + os.replace,
so a crash can't leave a half-written CSV. It also re-reads the file just before writing
and refuses if another session changed it since load().
"""
import csv, os, shutil, time

# Your data folder: JOB_SEARCH_DIR if set, else the current directory.
BASE = os.path.abspath(os.environ.get('JOB_SEARCH_DIR') or os.getcwd())
_seen = {}

def _p(name): return name if os.path.isabs(name) else os.path.join(BASE, name)

def load(name):
    p = _p(name)
    with open(p, newline='', encoding='utf-8') as f:
        r = csv.DictReader(f); rows = list(r); fields = list(r.fieldnames or [])
    _seen[p] = (os.path.getmtime(p), len(rows))
    return rows, fields

def save(name, rows, fields, allow_drop=0):
    p = _p(name)
    with open(p, newline='', encoding='utf-8') as f:
        cur = sum(1 for _ in csv.DictReader(f))
    if p in _seen and os.path.getmtime(p) != _seen[p][0]:
        raise RuntimeError(f'{name} changed since load() (another session wrote it). Reload and redo the change.')
    if len(rows) < cur - allow_drop:
        raise RuntimeError(f'Refusing to write {name}: {cur} rows now, new version has {len(rows)} (allow_drop={allow_drop}).')
    os.makedirs(os.path.join(BASE, 'backups'), exist_ok=True)
    stem = os.path.splitext(os.path.basename(p))[0]
    shutil.copy2(p, os.path.join(BASE, 'backups', f'{stem}-{time.strftime("%Y%m%d-%H%M%S")}.csv'))
    tmp = p + '.tmp'
    with open(tmp, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction='ignore', restval='')
        w.writeheader(); w.writerows(rows)
    os.replace(tmp, p)
    _seen[p] = (os.path.getmtime(p), len(rows))
    return len(rows)
