import { api } from '../lib/api.js';
import { card, esc, mount, pageHead } from '../lib/dom.js';

const bullets = (items) =>
  items?.length ? `<ul class="rules">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';

/** insights.json is written by Claude: { updated, headline, sections: [{ title, findings, actions }] }. */
export async function render() {
  const insights = await api.get('/api/insights');
  const subtitle = 'Patterns across your quizzes, applications and resumes.';

  if (!insights?.sections) {
    mount(
      `${pageHead('Insights', subtitle)}<div class="card card-b muted">No analysis yet. Ask Claude to write insights.json.</div>`,
    );
    return;
  }

  const sections = insights.sections
    .map((s) =>
      card(
        s.title,
        bullets(s.findings) +
          (s.actions?.length
            ? `<p class="small muted" style="margin:12px 0 6px">What changes</p>${bullets(s.actions)}`
            : ''),
      ),
    )
    .join('');

  mount(`
    ${pageHead('Insights', `${subtitle}${insights.updated ? ` Last run ${esc(insights.updated)}.` : ''}`)}
    ${insights.headline ? `<section class="card card-b spaced"><b>${esc(insights.headline)}</b></section>` : ''}
    <div class="grid g2">${sections}</div>`);
}
