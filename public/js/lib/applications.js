import { isISODate } from './dates.js';

/** Statuses that mean the application never went out. */
const NOT_SENT = new Set(['', 'skipped', 'closed', 'unknown']);
/** Statuses that mean a conversation is in progress. */
export const ACTIVE = ['recruiter_outreach', 'screening', 'interview', 'assessment'];
export const INTERVIEWING = ['screening', 'interview', 'assessment'];

const STAGE_LABELS = {
  recruiter_outreach: 'Recruiter',
  screening: 'Screening',
  interview: 'Interview',
  assessment: 'Assessment',
  applied: 'Applied',
  rejected: 'Rejected',
  skipped: 'Skipped',
  closed: 'Closed',
};

export const isSent = (app) => !NOT_SENT.has(app.status ?? '');
export const isActive = (app) => ACTIVE.includes(app.status);
export const gotReply = (app) => isActive(app) || app.status === 'rejected';
export const stageLabel = (status) => STAGE_LABELS[status] ?? status;

/** Newest first; rows without a valid date sink to the bottom. */
export const byNewest = (a, b) =>
  (isISODate(b.applied_at) ? b.applied_at : '').localeCompare(isISODate(a.applied_at) ? a.applied_at : '');

/** Notes are appended with " | "; the last entry is the latest update. */
export const latestNote = (app) => (app.notes ?? '').split('|').pop().trim();

export function stageBadge(status) {
  const tone =
    ACTIVE.includes(status) && status !== 'recruiter_outreach' ? 'accent' : status === 'rejected' ? 'bad' : '';
  return { tone, label: stageLabel(status) };
}
