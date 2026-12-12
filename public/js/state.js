import { api } from './lib/api.js';

/** Shared client state. Views load what they need and re-render from it. */
export const state = {
  tracks: [], // [{ id, label }]
  quiz: {}, // trackId -> { days, picks: { "date#index": pick } }
  stats: [],
  applications: [],
  events: [],
  controls: null,
  safety: null,
};

export const answerKey = (date, index) => `${date}#${index}`;

export async function loadTracks() {
  if (!state.tracks.length) state.tracks = await api.get('/api/tracks');
  await Promise.all(
    state.tracks.map(async ({ id }) => {
      const { days, answers } = await api.get(`/api/quiz?track=${id}`);
      const picks = Object.fromEntries(answers.map((a) => [answerKey(a.quiz_date, a.q), a.pick]));
      state.quiz[id] = { days, picks };
    }),
  );
}

export async function loadApplications() {
  state.applications = (await api.get('/api/applications')).applications;
}

export async function loadControls() {
  state.controls = (await api.get('/api/controls')).controls;
}

/** Visible questions in a day that haven't been answered yet. */
export function unanswered(trackId, day) {
  const { picks } = state.quiz[trackId];
  return day.questions.filter((q, i) => !q.hidden && picks[answerKey(day.date, i)] == null).length;
}

/** The newest dated quiz day for a track (ignoring the extra-practice bank). */
export const latestDay = (trackId) => state.quiz[trackId]?.days.filter((d) => d.date !== 'bank').at(-1);
