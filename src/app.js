// The page: render the sources, run the searches and show the answers. No framework, no build step.
import {
  exportSources, loadHistory, loadSources, mergeSource, normalizeSource, pushHistory, removeSource, saveHistory, saveSources,
} from './store.js';
import { runSearch, testSource, describeState } from './search.js';
import { readElo, webLink } from './elo.js';

const $ = (selector) => document.querySelector(selector);
const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value !== undefined && value !== false && value !== null) node.setAttribute(key, value);
  }
  // Everything that comes from an endpoint is inserted as text, never as HTML.
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false).map((child) => (child instanceof Node ? child : String(child))));
  return node;
};

const state = {
  sources: loadSources(),
  history: loadHistory(),
  results: [],
  editing: null,
  states: new Map(),
};

function persist() {
  saveSources(state.sources);
}

function renderSources() {
  const box = $('#sources');
  box.replaceChildren();
  if (!state.sources.length) {
    box.append(el('p', { class: 'empty' }, 'No source yet. Add the ELO Indexserver or an Elasticsearch endpoint.'));
    return;
  }
  const template = $('#source-row');
  for (const source of state.sources) {
    const row = template.content.firstElementChild.cloneNode(true);
    row.querySelector('.source-label').textContent = source.label;
    row.querySelector('.source-kind').textContent = source.kind === 'elo' ? 'ELO IX' : 'Elasticsearch';
    row.querySelector('.source-url').textContent = source.kind === 'elastic' ? `${source.url} · ${source.index}` : source.url;
    const verdict = state.states.get(source.id);
    const dot = row.querySelector('.dot');
    dot.className = `dot ${verdict ? (verdict.state === 'ok' ? 'ok' : verdict.state === 'refused' ? 'warn' : 'bad') : ''}`;
    row.querySelector('.source-state').textContent = verdict ? `${describeState(verdict.state)}${verdict.detail ? ` · ${verdict.detail}` : ''}` : 'not checked yet';
    const active = row.querySelector('.source-active');
    active.checked = source.active !== false;
    active.addEventListener('change', () => {
      state.sources = mergeSource(state.sources, { ...source, active: active.checked });
      persist();
    });
    row.querySelector('.edit').addEventListener('click', () => openForm(source));
    row.querySelector('.remove').addEventListener('click', () => {
      if (!window.confirm(`Remove "${source.label}" from this browser?`)) return;
      state.sources = removeSource(state.sources, source.id);
      state.states.delete(source.id);
      persist();
      renderSources();
    });
    box.append(row);
  }
}

function formValues() {
  return {
    kind: $('#kind').value,
    label: $('#label').value,
    url: $('#url').value,
    index: $('#index').value,
    user: $('#user').value,
    password: $('#password').value,
    apiKey: $('#apiKey').value,
  };
}

function openForm(source = null) {
  state.editing = source;
  $('#source-form').hidden = false;
  const values = source ?? { kind: 'elo', label: '', url: '', index: '', user: '', password: '', apiKey: '' };
  $('#kind').value = values.kind;
  $('#label').value = values.label;
  $('#url').value = values.url;
  $('#index').value = values.index ?? '';
  $('#user').value = values.user ?? '';
  $('#password').value = values.password ?? '';
  $('#apiKey').value = values.apiKey ?? '';
  toggleKindFields();
}

function toggleKindFields() {
  const elastic = $('#kind').value === 'elastic';
  for (const field of document.querySelectorAll('.only-elastic')) field.hidden = !elastic;
  $('#source-hint').textContent = elastic
    ? 'Elasticsearch must allow this origin: http.cors.enabled true, and http.cors.allow-origin for this page.'
    : 'The Indexserver must allow this origin (CORS) and the user needs read permissions on the repository.';
}

function closeForm() {
  state.editing = null;
  $('#source-form').hidden = true;
}

function saveForm(event) {
  event.preventDefault();
  try {
    const source = normalizeSource(formValues(), { id: state.editing?.id });
    state.sources = mergeSource(state.sources, source);
    persist();
    closeForm();
    renderSources();
    void checkSource(source);
  } catch (error) {
    $('#source-hint').textContent = error.message;
  }
}

async function checkSource(source) {
  const verdict = await testSource(source);
  state.states.set(source.id, verdict);
  renderSources();
}

async function checkAll() {
  await Promise.all(state.sources.map((source) => checkSource(source)));
}

function renderHistory() {
  const box = $('#history');
  box.replaceChildren();
  if (!state.history.length) return;
  box.append(el('span', { class: 'hint' }, 'Recent:'),
    ...state.history.slice(0, 8).map((entry) => el('button', {
      type: 'button',
      class: 'ghost',
      onclick: () => { $('#query').value = entry; void runCurrentSearch(); },
    }, entry)));
}

function renderResults() {
  const box = $('#results');
  box.replaceChildren();
  if (!state.results.length) {
    box.append(el('p', { class: 'empty' }, 'Nothing searched yet.'));
    return;
  }
  const wrapper = el('div', { class: 'results' });
  for (const result of state.results) {
    const block = el('div', { class: 'source-block' });
    const head = el('header', {},
      el('div', {}, el('strong', {}, result.source.label), ' ', el('span', { class: 'pill' }, result.source.kind === 'elo' ? 'ELO IX' : 'Elasticsearch')),
      el('span', { class: `state ${result.state === 'ok' ? 'ok' : result.state === 'refused' ? 'warn' : 'bad'}` },
        result.state === 'ok' ? `${result.total} hit(s) in ${result.took} ms` : describeState(result.state)));
    block.append(head);
    if (result.state !== 'ok') {
      block.append(el('div', { class: 'hit' }, el('div', { class: 'hit-meta' }, result.error)));
    } else if (!result.hits.length) {
      block.append(el('div', { class: 'hit' }, el('div', { class: 'hit-meta' }, 'No hit.')));
    } else {
      for (const hit of result.hits) block.append(renderHit(result.source, hit));
    }
    wrapper.append(block);
  }
  box.append(wrapper);
}

function renderHit(source, hit) {
  if (source.kind === 'elastic') {
    const raw = el('pre', { class: 'raw', hidden: true }, JSON.stringify(hit.fields, null, 2));
    return el('div', { class: 'hit' },
      el('div', { class: 'hit-title' }, hit.title || hit.id),
      el('div', { class: 'hit-meta' }, `${hit.index || ''} · ${hit.id}${hit.score === null ? '' : ` · score ${hit.score}`}`),
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'ghost', onclick: () => { raw.hidden = !raw.hidden; } }, 'Raw JSON'),
        ...(source.user || source.apiKey ? [] : [])),
      raw);
  }
  const details = el('div', { hidden: true });
  const open = async () => {
    details.hidden = false;
    details.replaceChildren(el('p', { class: 'hit-meta' }, 'Reading the object...'));
    try {
      const object = await readElo(source, hit.id);
      details.replaceChildren(
        el('div', { class: 'hit-meta' }, `${object.mask || 'no mask'} · ${object.path || 'no path'}`),
        el('div', { class: 'row' },
          el('a', { href: webLink(source.url, hit.id), target: '_blank', rel: 'noopener noreferrer' }, 'Open in ELO web client'),
          el('code', {}, hit.id)),
        el('pre', {}, Object.entries(object.fields).map(([name, value]) => `${name}: ${value}`).join('\n') || 'No index fields.'));
    } catch (error) {
      details.replaceChildren(el('p', { class: 'state bad' }, error.message));
    }
  };
  return el('div', { class: 'hit' },
    el('div', { class: 'hit-title' }, hit.name || hit.id),
    el('div', { class: 'hit-meta' }, `${hit.mask || 'no mask'} · ${hit.id}`),
    el('div', { class: 'row' },
      el('button', { type: 'button', class: 'ghost', onclick: () => { void open(); } }, 'Read object'),
      el('a', { href: webLink(source.url, hit.id), target: '_blank', rel: 'noopener noreferrer' }, 'Web client')),
    details);
}

async function runCurrentSearch() {
  const query = $('#query').value.trim();
  const summary = $('#summary');
  if (!state.sources.length) { summary.textContent = 'Add a source first.'; return; }
  summary.textContent = 'Searching...';
  state.results = await runSearch(state.sources, query);
  const ok = state.results.filter((result) => result.state === 'ok');
  summary.textContent = `${ok.length} of ${state.results.length} source(s) answered · ${ok.reduce((sum, result) => sum + result.total, 0)} hit(s)`;
  if (query) {
    state.history = pushHistory(state.history, query);
    saveHistory(state.history);
    renderHistory();
  }
  renderResults();
}

function exportToClipboard() {
  const text = exportSources(state.sources);
  navigator.clipboard?.writeText(text).then(
    () => { $('#summary').textContent = 'Sources copied without passwords.'; },
    () => { window.prompt('Copy the sources:', text); });
}

async function importFromClipboard() {
  const text = window.prompt('Paste the exported sources:');
  if (!text) return;
  try {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) throw new Error('The file must hold a list of sources');
    for (const entry of parsed) {
      const source = normalizeSource(entry);
      state.sources = mergeSource(state.sources, source);
    }
    persist();
    renderSources();
    $('#summary').textContent = `${parsed.length} source(s) imported: passwords are not in the export, type them again.`;
  } catch (error) {
    $('#summary').textContent = `Import failed: ${error.message}`;
  }
}

function wire() {
  $('#add-source').addEventListener('click', () => openForm());
  $('#cancel-source').addEventListener('click', closeForm);
  $('#source-form').addEventListener('submit', saveForm);
  $('#kind').addEventListener('change', toggleKindFields);
  $('#test-source').addEventListener('click', async () => {
    try {
      const source = normalizeSource(formValues(), { id: state.editing?.id });
      $('#source-hint').textContent = 'Testing...';
      const verdict = await testSource(source);
      state.states.set(source.id, verdict);
      $('#source-hint').textContent = `${describeState(verdict.state)}${verdict.detail ? ` · ${verdict.detail}` : ''}`;
      renderSources();
    } catch (error) {
      $('#source-hint').textContent = error.message;
    }
  });
  $('#search-form').addEventListener('submit', (event) => { event.preventDefault(); void runCurrentSearch(); });
  $('#clear-results').addEventListener('click', () => {
    state.results = [];
    $('#summary').textContent = '';
    renderResults();
  });
  $('#export-sources').addEventListener('click', exportToClipboard);
  $('#import-sources').addEventListener('click', () => { void importFromClipboard(); });
}

wire();
renderSources();
renderHistory();
renderResults();
if (state.sources.length) void checkAll();
