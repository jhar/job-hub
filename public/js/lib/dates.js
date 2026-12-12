/** Dates in the records are plain "YYYY-MM-DD" strings in the user's local time. */

const pad = (n) => String(n).padStart(2, '0');

export const toISODate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Parse "YYYY-MM-DD" at local noon, which avoids off-by-one days around DST changes. */
export const parseDate = (s) => new Date(`${s}T12:00:00`);

export const isISODate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '');

export const addDays = (s, days) => {
  const d = parseDate(s);
  d.setDate(d.getDate() + days);
  return toISODate(d);
};

/** Monday of the week containing `s`. */
export const weekStart = (s) => addDays(s, -((parseDate(s).getDay() + 6) % 7));

export const formatDate = (s, options) => parseDate(s).toLocaleDateString(undefined, options);

export const formatDay = (s) => formatDate(s, { weekday: 'short', month: 'short', day: 'numeric' });

export const formatDateTime = (iso) =>
  new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
