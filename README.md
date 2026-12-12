# Job hub

A small local dashboard for a job search that you run with Claude.

Claude does the work (finding roles, applying, watching your inbox, writing daily practice quizzes) and
keeps its records as plain files in a folder. The job hub reads that folder and gives you one place to:

- **Today**: applications sent today, this week and in total, upcoming calls, active conversations,
  and what's left in today's quiz.
- **Quizzes**: a daily multiple-choice set across tracks (dev, Python, certs, DSA) with explanations
  for every option, links to docs, accuracy by area, and an "ask Claude for more" button.
- **Applications**: daily, weekly and monthly charts, reply rates by platform, and a searchable table.
- **Insights**: patterns Claude found across your applications and quiz results.
- **Resumes**: every resume PDF, with how often each one was sent.
- **Rules**: the rules Claude follows, plus controls you set: pause or speed up, minimum per day,
  sources on or off, companies to never apply to or to go after first, and free-form notes for Claude.

Plain Node with the built-in SQLite module and browser-native ES modules: no runtime dependencies,
no build step, no accounts, and no network calls except Google Fonts. Your data stays on your machine.

## Quick start

With Docker:

```sh
git clone https://github.com/jhar/job-hub.git
cd job-hub
docker compose up -d --build
open http://localhost:4300        # shows the fake data in ./example
```

Or with Node 22.13 or newer (it uses the built-in `node:sqlite`):

```sh
npm start                         # http://127.0.0.1:4300, reads ./example
```

## Use your own data

Keep your data in its own folder, outside this repo, so it can never be committed by accident.

```sh
cp -r example ../my-job-search
cp .env.example .env              # JOB_SEARCH_DIR=../my-job-search
docker compose up -d --build
# or: JOB_SEARCH_DIR=../my-job-search npm start
```

Then clear out the example rows and fill in your own. The files:

| File | Written by | What it is |
| --- | --- | --- |
| `applications.csv` | Claude | One row per application |
| `outreach.csv` | Claude | Notes and emails to people |
| `events.json` | Claude and the app | Upcoming calls and interviews |
| `controls.json` | the app (Rules page) | Your instructions to Claude |
| `quiz/*.json` | Claude | Daily quizzes and extra question banks |
| `quiz/requests.json` | the app | "Ask Claude for more" requests |
| `rules.json`, `insights.json`, `resumes.json` | Claude | Text for the Rules, Insights and Resumes pages |
| `*.pdf`, `resumes/*.pdf` | you | Your resumes |
| `.hub/hub.db`, `backups/hub/` | the app | Quiz answers and hourly snapshots |

`example/CLAUDE.md` spells out every format for Claude. Copying `example` copies it too.

## Driving it with your own Claude

The hub never talks to Claude. Claude works on the files and the hub shows them, so any way of giving
Claude access to the folder works. You need your own Claude plan.

**Claude Code (terminal, desktop app or IDE).** Open a session in your data folder. Claude Code reads
the `CLAUDE.md` there automatically, so it already knows the file formats and to check `controls.json`
before applying. Then ask in plain words, for example:

- "Write today's quiz: 5 questions on React, Node and SQL, with notes on every option."
- "Find 10 remote senior frontend roles posted in the last day and log them in applications.csv."
- "I have a recruiter screen with Initech on Tuesday at 10. Add it to events."
- "Look at applications.csv and update insights.json with what's getting replies."

To let Claude apply for you in the browser, connect Claude in Chrome (or another browser tool you trust)
and review what it submits until you trust it.

**Scheduled runs.** For a quiz every weekday morning or an inbox check every hour, use a scheduled task
in Claude, or cron with headless Claude Code:

```sh
# crontab: weekday quiz at 8:30
30 8 * * 1-5 cd ~/my-job-search && claude -p "Write today's quiz per CLAUDE.md" >> .hub/cron.log 2>&1
```

**Claude projects or Cowork.** Give Claude access to the data folder and add the contents of
`example/CLAUDE.md` to the project instructions.

**Safe CSV writes.** Ask Claude to write the CSVs only through `tools/safe_csv.py`:

```sh
JOB_SEARCH_DIR=~/my-job-search python3 -c "
import sys; sys.path.insert(0, 'tools'); from safe_csv import load, save
rows, fields = load('applications.csv')
rows.append({'company': 'Acme', 'role': 'Engineer', 'applied_at': '2026-12-12', 'status': 'applied'})
save('applications.csv', rows, fields)"
```

It backs the file up first, writes atomically, refuses to drop rows unless told to, and refuses if
another session changed the file since it was loaded. The hub also snapshots your records every hour
into `backups/hub/` and shows a warning on Today if a file ever gets smaller.

## Development

```sh
npm install        # dev tooling only (Prettier)
npm run dev        # restart on changes
npm test           # node:test, against a temp copy of ./example
npm run format     # Prettier
```

```
src/
  server.js        entry point: reads config, listens, schedules snapshots
  app.js           HTTP routes and static file serving
  config.js        environment variables
  files.js         JSON and CSV helpers
  db.js            SQLite schema (quiz answers, controls history)
  quiz.js          quiz tracks, answers, stats, "ask for more" requests
  controls.js      controls.json validation
  events.js        events.json
  resumes.js       resume PDFs and usage counts
  snapshots.js     hourly backups and the shrink alert
public/
  index.html       app shell
  css/app.css
  js/main.js       hash router and event delegation
  js/state.js      shared client state and loaders
  js/lib/          DOM, API, date and application helpers
  js/views/        one module per page
test/              API and parser tests
tools/safe_csv.py  safe CSV writer for scripts and Claude
example/           sample data folder
```

### API

| Method and path | What it does |
| --- | --- |
| `GET /api/tracks` | Quiz tracks |
| `GET /api/quiz?track=dev` | Days and saved answers for one track |
| `POST /api/quiz/answer` | `{track, date, q, pick}` |
| `GET /api/quiz/stats` | Accuracy by area |
| `POST /api/quiz/more` | `{track}`: adds a request to `quiz/requests.json` |
| `GET /api/applications` | `applications.csv` and `outreach.csv` as JSON |
| `GET`, `POST`, `DELETE /api/events` | List, add (`{date, title, ...}`), remove (`?id=`) |
| `GET`, `POST /api/controls` | Read or update `controls.json` |
| `GET /api/rules`, `/api/insights`, `/api/resumes` | Page content from the data folder |
| `GET /api/safety`, `POST /api/safety/clear` | Snapshot alert status |
| `GET /resume?path=` | A resume PDF |
| `GET /export/hub.db` | Consistent copy of the database |

## Security

There is no login. By default the server only listens on `127.0.0.1`. To open it from a phone on your
home network, set `HOST=0.0.0.0` (Node) or change the port mapping to `"4300:4300"` in
`docker-compose.yml`, and only on a network you trust. Never forward it to the internet.

## License

MIT. See [LICENSE](LICENSE).
