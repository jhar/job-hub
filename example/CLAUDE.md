# Job search data folder

This folder holds my job search records. A local dashboard (job hub) reads these files and shows them
to me. Follow this contract whenever you work here.

## Before any job-search work
- Read `controls.json` first. Its values are my instructions:
  - `mode`: `pause` means do not apply to anything. `normal` or `full throttle` means go.
  - `daily_target`: minimum applications per weekday (a floor, not a cap).
  - `lanes`: sources I've turned on or off.
  - `blocked_companies`, `blocked_tech`: never apply to these.
  - `priority_companies`: go after these first.
  - `notes_for_claude`: free-form instructions from me. Follow them.
- Check `applications.csv` for duplicates before every application.

## Records you write
- `applications.csv` (columns: company, role, applied_at YYYY-MM-DD, platform, location, status, jd_link,
  salary, resume, notes). Statuses: applied, screening, interview, assessment, recruiter_outreach,
  rejected, skipped, closed. Append notes with ` | ` between updates.
  Write it ONLY through `tools/safe_csv.py` from the job hub repo (it backs up, refuses to shrink the
  file, and refuses if someone else wrote it since you loaded it). Never open the CSV for writing directly.
- `outreach.csv` (date, company, contact, channel, type, status, source, notes): same rule.
- `events.json`: upcoming calls and interviews, a sorted array of
  `{id, date: "YYYY-MM-DD", time, title, company, kind, notes, added_by: "claude"}`. Remove canceled ones.
- `quiz/quizzes.json`: daily practice quiz. Append one day per run:
  `{date, title, lesson?, questions: [{area, prompt, code?, options: [4 strings], answer: 0-3, trap?: 0-3,
  why, option_notes?: [4 strings], learn?: [{title, url}]}]}`. Other tracks use the same shape:
  `quiz/python.json`, `quiz/certs.json`, `quiz/dsa.json`. Extra questions go in `quiz/bank-<track>.json`
  (a flat array of questions). When `quiz/requests.json` has entries with `done: false`, add a batch to
  the bank and set them to `done: true`.
- `rules.json`: `{updated, sections: [{title, items: [..]}]}`. Plain-language rules you follow, shown
  on the Rules page. Update it when my rules change.
- `insights.json`: `{updated, headline, sections: [{title, findings: [..], actions: [..]}]}`. Patterns
  across applications and quiz results.
- `resumes.json`: `{"resumes/<file>.pdf": {label, use}}` for each resume PDF.

## Files the hub writes (read them, don't edit them)
- `.hub/hub.db` (quiz answers), `practice/responses.json`, `quiz/requests.json`, `backups/hub/`.
- The hub also writes `controls.json` and `events.json` when I edit them in the UI. Re-read before you change them.
