/** Small DOM and templating helpers. Views render with template strings, so escape all data. */

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c]);

/** Join a mapped list into one string, or return `empty` when the list is empty. */
export const each = (items, render, empty = '') => (items.length ? items.map(render).join('') : empty);

/** Render into the main view and let the app shell know (it refreshes the sidebar). */
export const mount = (html) => {
  $('#view').innerHTML = html;
  document.dispatchEvent(new CustomEvent('view:rendered'));
};

export const pageHead = (title, subtitle = '', aside = '') => `
  <div class="head">
    <div><h1>${esc(title)}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}</div>
    ${aside}
  </div>`;

export const card = (title, body, aside = '', cls = '') => `
  <section class="card ${cls}">
    <div class="card-h"><h2>${esc(title)}</h2>${aside}</div>
    <div class="card-b">${body}</div>
  </section>`;

export const percent = (part, whole) => (whole ? Math.round((100 * part) / whole) : 0);

export const progress = (pct, good = false) =>
  `<div class="progress ${good ? 'good' : ''}"><i style="width:${pct}%"></i></div>`;

/** Segmented control: options is [[value, label], ...]. */
export const segmented = (name, options, current, label) => `
  <div class="seg" role="group" aria-label="${esc(label)}">
    ${options
      .map(
        ([value, text]) =>
          `<button type="button" data-${name}="${esc(value)}" aria-pressed="${value === current}">${esc(text)}</button>`,
      )
      .join('')}
  </div>`;
