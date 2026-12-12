import { api } from '../lib/api.js';
import { esc, mount, pageHead } from '../lib/dom.js';
import { formatDate } from '../lib/dates.js';

const shortDate = (iso) => (iso ? formatDate(iso.slice(0, 10), { month: 'short', day: 'numeric' }) : 'never');

export async function render() {
  const { resumes, labels } = await api.get('/api/resumes');
  resumes.sort((a, b) => b.uses - a.uses || a.path.localeCompare(b.path));

  const cards = resumes.map((r) => {
    const { label = r.name, use = 'No notes yet. Describe it in resumes.json.' } = labels[r.path] ?? {};
    const href = `/resume?path=${encodeURIComponent(r.path)}`;
    return `
      <section class="card">
        <div class="card-h"><h2>${esc(label)}</h2><a class="btn" href="${href}" target="_blank" rel="noopener">Open</a></div>
        <div class="card-b">
          <p class="muted" style="margin:0 0 6px">${esc(use)}</p>
          <p class="small muted" style="margin:0 0 12px">
            <span class="mono">${esc(r.path)}</span> · sent ${r.uses} time${r.uses === 1 ? '' : 's'}
            · last ${shortDate(r.last_used)} · updated ${shortDate(r.modified)}
          </p>
          <iframe class="pdfprev" src="${href}#toolbar=0&view=FitH" title="${esc(label)} preview" loading="lazy"></iframe>
        </div>
      </section>`;
  });

  mount(`
    ${pageHead('Resumes', 'Every resume in your data folder, and how often each one has gone out.')}
    <div class="grid g2">${cards.join('') || '<p class="muted">No resumes yet. Put PDFs in the resumes/ folder.</p>'}</div>`);
}
