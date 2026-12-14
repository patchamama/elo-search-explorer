// The page of the explorer, running on this browser only: every call goes to the source the user configured.
import {
  exportSources, loadHistory, loadSources, mergeSource, normalizeSource, pushHistory, removeSource, saveHistory, saveSources,
} from './store.js';
import { describeState, indexFields, readObject, runSearch, searchOne, testSource } from './search.js';
import { eloBase, ixClient, webLink } from './elo.js';
import { requestBody, runBody } from './elastic.js';
import { MODES, THEMES, applyMode, applyTheme, loadMode, loadTheme, rememberAndApply, rememberModeAndApply } from './theme.js';
import { kindOf, mediaQuery, mediaSource, playable } from './media.js';
import { esc, icon, mark, terms } from './view.js';
import * as Samples from './samples.js';

const $ = (id) => document.getElementById(id);

// Same examples the explorer always had: they are the fastest way to see what an index answers.
const EXAMPLES = [
  ['#d9467a', 'By document type', [['PDF files', 'elo_ext:pdf'], ['XML files', 'elo_ext:xml'], ['JavaScript files', 'elo_ext:js'], ['JSON and CSS', 'elo_ext:(json OR css)'],
    ['Web pages', 'elo_ext:html'], ['Images', 'elo_ext:(svg OR png OR jpg)'], ['Office documents', 'elo_ext:(docx OR xlsx OR pptx)'], ['PDFs about one vendor', 'Computerblitz AND elo_ext:pdf']]],
  ['#ee7203', 'The sample documents', [['Everything about Computerblitz', 'Computerblitz'], ['Contracts and their termination', 'contract* AND terminat*'],
    ['The notice period e-mail', '"notice period"'], ['Project Quetzal', 'Quetzal'], ['XML invoices by name', 'title_none:invoice*'], ['An IBAN in the content', 'DE02120300000000202051']]],
  ['#3566e0', 'Words and phrases', [['Exact phrase', '"three months notice"'], ['Words close to each other', '"payment days"~5'], ['Both words required', 'Monitor AND Tastatur'],
    ['Either word', 'invoice OR Rechnung'], ['One without the other', 'Computerblitz NOT Gutschrift'], ['More weight for one word', 'contract^3 Nimbus']]],
  ['#1f9d6b', 'Patterns', [['Words that start with\u2026', 'Rech*'], ['One unknown letter', 'Keller OR Ke?ler'], ['Spelling mistake allowed', 'Computerblits~1'],
    ['Regular expression (order number)', 'summary_none:/[0-9]{4}/'], ['Range of names', 'title_none:[a TO c]'], ['Has a form field', '_exists_:LINE_ACCOUNTING_NUMBER']]],
  ['#0aa2c0', 'Audio and video', [['Every audio file', mediaQuery('audio')], ['Every video', mediaQuery('video')], ['Audio with a name about a call', 'title_none:call* AND elo_ext:(mp3 OR wav OR ogg)']]],
  ['#8b4fd6', 'ELO fields (form fields need documents with that form)', [['Only document content', 'summary_none:IBAN'], ['Only names', 'title_none:contract*'], ['Documents of one form', 'sord_maskName:Beleg'],
    ['Invoice number (code)', 'LINE_ACCOUNTING_NUMBER:CB-2026*'], ['Form field by value', 'LINE_DX_STATUS:Done'], ['Filed in the last day', 'sord_tstamp:[now-1d TO *]']]],
];

const state = { sources: loadSources(), current: '', history: loadHistory(), shown: [], lastQuery: '', states: new Map() };

const source = () => state.sources.find((entry) => entry.id === state.current) || state.sources[0] || null;
const persist = () => saveSources(state.sources);

function fillSources() {
  const box = $('source');
  box.replaceChildren(...state.sources.map((entry) => {
    const option = document.createElement('option');
    option.value = entry.id;
    option.textContent = entry.name;
    return option;
  }));
  if (!state.sources.some((entry) => entry.id === state.current)) state.current = state.sources[0]?.id ?? '';
  box.value = state.current;
  $('source-list').replaceChildren(...state.sources.map((entry) => {
    const row = document.createElement('div');
    row.className = 'row';
    row.style.margin = '6px 0';
    const name = document.createElement('b');
    name.textContent = entry.name;
    const where = document.createElement('span');
    where.className = 'muted';
    where.textContent = `${entry.url}${entry.esUrl ? ' · Elasticsearch' : ' · Index Server'}${state.states.has(entry.id) ? ` · ${describeState(state.states.get(entry.id).state)}` : ''}`;
    const remove = document.createElement('button');
    remove.textContent = 'Remove';
    remove.onclick = () => {
      if (!window.confirm(`Remove "${entry.name}" from this browser?`)) return;
      state.sources = removeSource(state.sources, entry.id);
      persist();
      fillSources();
      void checkSamples();
    };
    row.append(name, where, remove);
    return row;
  }));
  $('swagger').href = source() ? `${eloBase(source().url)}/rest/IXServicePortIF` : '#';
  $('request-card').hidden = !source()?.esUrl;
  showRequest();
}

// A body the page shows in the editable box, exactly what a search sends.
function showRequest() {
  $('body').value = JSON.stringify(requestBody(state.lastQuery || 'Computerblitz'), null, 2);
  const current = source();
  $('engine-hint').textContent = current && !current.esUrl
    ? 'This source has no Elasticsearch URL: the search runs through the Index Server (findDirect): words and elo_ext:pdf.'
    : '';
}

async function describe(index) {
  const item = state.shown[index];
  if (!item) return;
  const card = document.querySelector(`.hit[data-i="${index}"]`);
  try {
    item.object = await readObject(source(), item.guid);
    if (!card || state.shown[index] !== item) return;
    if (item.object.ext || /\.(\w+)$/.test(item.name)) item.ext = item.object.ext || item.ext;
    card.querySelector('.path').textContent = item.object.path || '(repository root)';
    card.querySelector('.mask').textContent = `Mask: ${item.object.mask || '(none)'}`;
    card.querySelector('.ext').textContent = item.ext;
    const iconNode = card.querySelector('.icon');
    if (iconNode) iconNode.innerHTML = `<span>${iconFor(item.ext)}</span>`;
    // A document that the Indexserver hands out as a stream can be played here.
    if (playable(item.object)) {
      const actions = card.querySelector('.actions');
      if (actions && !actions.querySelector('[data-do="play"]')) {
        const play = document.createElement('button');
        play.className = 'primary';
        play.dataset.do = 'play';
        play.textContent = item.object.kind === 'video' || kindOf(item.object.ext) === 'video' ? 'Play video' : 'Play audio';
        actions.prepend(play);
      }
    }
  } catch (error) {
    if (card) card.querySelector('.path').textContent = error.message;
  }
}

function factsOf(item) {
  const get = (name) => item.fields?.[name]?.[0];
  const lines = Object.keys(item.fields ?? {}).filter((name) => name.startsWith('LINE_') && !name.startsWith('LINE_ELO') && !name.includes('.'))
    .map((name) => `<dt>${esc(name.slice(5))}</dt><dd>${esc(item.fields[name].join(', '))}</dd>`);
  // The name is already the title of the card: its highlights would only repeat it.
  const found = Object.entries(item.highlight ?? {}).filter(([name]) => !/title/.test(name)).slice(0, 2);
  const marks = found.map(([name, values]) => `<dt>${esc(name.replace(/_(none|de|en)$/, ''))}</dt><dd>${values.slice(0, 2).map((value) => mark(value, terms(state.lastQuery))).join(' \u2026 ')}</dd>`).join('');
  return lines.length || marks ? `<dl class="facts">${lines.join('')}${marks}</dl>` : '';
}

// The icon of a card as the file extension says: the same table the rest of the page uses.
const iconFor = (ext) => icon(ext);

function renderResults(results) {
  const out = $('out');
  const blocks = [];
  const pending = [];
  for (const result of results) {
    if (result.state !== 'ok') {
      blocks.push(`<div class="card"><b>${esc(result.source.name)}</b>: <span class="bad">${esc(describeState(result.state))}</span><p class="muted">${esc(result.error)}</p></div>`);
      continue;
    }
    const start = state.shown.length;
    state.shown.push(...result.documents.map((document) => ({ ...document })));
    const cards = result.documents.map((document, offset) => {
      const index = start + offset;
      const name = mark(document.name, terms(state.lastQuery));
      return `<article class="card hit" data-i="${index}">
        <div class="head"><div class="icon"><span>${icon(document.ext)}</span></div>
          <div class="title"><h3>${name}</h3><div class="path">&hellip;</div></div>
          <span class="ext">${esc(document.ext)}</span></div>
        <div class="meta"><span class="tag mask">Mask: ${esc(document.mask || '\u2026')}</span><span class="tag">id ${esc(document.id !== '' && document.id !== undefined ? document.id : '?')}</span><code>${esc(document.guid)}</code></div>
        ${factsOf(document)}
        <div class="actions">
          <button class="primary" data-do="details">Details</button>
          <button class="blue" data-do="web">Web Client</button>
          <a class="btn" href="${esc(webLink(source().url, document.guid))}" target="_blank" rel="noopener noreferrer">Open</a>
          <a class="btn" href="elodms://(${esc(document.guid)})">Java Client</a>
        </div></article>`;
    }).join('');
    blocks.push(`<p class="muted">${result.source.name}: ${result.documents.length} documents in ${result.took} ms (${result.engine === 'elasticsearch' ? 'iSearch' : 'Index Server'})</p>${cards}`);
    pending.push(...result.documents.map((_, offset) => start + offset));
  }
  out.innerHTML = blocks.join('') || '<div class="card muted">Nothing found.</div>';
  // The cards have to exist before their details (mask, path, stream) are asked for.
  for (const index of pending) void describe(index);
}

async function search(query) {
  const current = source();
  if (!current) { $('out').innerHTML = '<div class="card bad">Add a source first.</div>'; return; }
  state.lastQuery = query;
  $('q').value = query;
  state.history = pushHistory(state.history, query);
  saveHistory(state.history);
  drawHistory();
  showRequest();
  $('out').innerHTML = '<div class="card muted">Searching\u2026</div>';
  state.shown = [];
  renderResults(await runSearch([current], query));
}

function drawHistory() {
  const box = $('history');
  box.hidden = !state.history.length;
  box.querySelector('summary').textContent = `History (${state.history.length})`;
  const list = box.querySelector('div');
  list.replaceChildren(...state.history.map((query) => {
    const button = document.createElement('button');
    button.textContent = query;
    button.onclick = () => { void search(query); };
    return button;
  }));
  const clear = document.createElement('button');
  clear.textContent = 'Clear';
  clear.className = 'bad';
  clear.onclick = () => { state.history = []; saveHistory(state.history); drawHistory(); };
  list.append(clear);
}

// ---- Test documents, filed by this browser through the Indexserver
let missing = [];
const sampleState = (html) => { $('sample-state').innerHTML = html; };

// The sample files ship with the page, so they can be listed before any source exists; filing them cannot.
function listMissing(names, note = '') {
  const total = Samples.SAMPLES.length;
  return `<details class="missing"><summary class="bad">${names.length} of ${total} sample files are not in the repository</summary>`
    + `<ul>${names.map((name) => `<li>${icon(name.split('.').pop())} ${esc(name)}</li>`).join('')}</ul></details>${note}`;
}

async function checkSamples() {
  const total = Samples.SAMPLES.length;
  const current = source();
  // Without an IX endpoint there is nothing to file into: say which endpoint is missing and how to add it.
  if (!current) {
    sampleState(listMissing(Samples.SAMPLES.map((sample) => sample.name), '<p class="muted">Configure the IX API endpoint of a source to file them.</p>'));
    $('sample-target').textContent = 'No IX endpoint yet.';
    $('add-samples').disabled = true;
    $('all-samples').disabled = true;
    $('all-samples').textContent = `Send all ${total} again`;
    $('configure').hidden = false;
    return;
  }
  $('configure').hidden = true;
  $('all-samples').disabled = false;
  $('all-samples').textContent = `Send all ${total} again`;
  $('sample-target').textContent = `Files go to the folder "ELO Explorer samples" of ${current.name} through ${eloBase(current.url)}/rest/IXServicePortIF.`;
  try {
    missing = await Samples.missing(ixClient(current));
    sampleState(missing.length
      ? listMissing(missing, `<p class="muted">${total - missing.length} of ${total} already there.</p>`)
      : `<span class="ok">&#10003; All ${total} sample files are in the repository.</span>`);
  } catch (error) {
    sampleState(`<span class="bad">${esc(error.message)}</span>`);
    missing = [];
  }
  $('add-samples').disabled = !missing.length;
  $('add-samples').textContent = missing.length ? `Add the missing sample files (${missing.length})` : 'Add the missing sample files';
}

async function fileAll(files) {
  $('add-samples').disabled = $('pick').disabled = true;
  const failed = [];
  try {
    const ix = ixClient(source());
    const parent = await Samples.folder(ix);
    for (const [index, file] of files.entries()) {
      sampleState(`Filing ${index + 1} of ${files.length}: <b>${esc(file.name)}</b>\u2026`);
      try {
        await Samples.upload(ix, parent, file.name, file.content);
      } catch (error) {
        failed.push(`${file.name}: ${error.message}`);
      }
    }
  } catch (error) {
    failed.push(error.message);
  }
  $('pick').disabled = false;
  await checkSamples();
  $('sample-state').innerHTML += `<div class="${failed.length ? 'bad' : 'ok'}">${failed.length ? failed.map(esc).join('<br>') : `${files.length} file(s) filed. Search results appear once ELO has indexed them.`}</div>`;
}

// ---- Wiring
$('source').onchange = () => {
  state.current = $('source').value;
  $('out').innerHTML = '';
  fillSources();
  showRequest();
  void checkSamples();
};
$('settings').onclick = () => { fillSources(); $('sources').showModal(); };
$('sources-close').onclick = () => $('sources').close();
$('details-close').onclick = () => $('details').close();
$('player-close').onclick = () => $('player').close();
$('community').onclick = () => {
  const form = $('source-add');
  form.name.value = 'ELO Community';
  form.url.value = 'https://community.elo.com/community/ix';
  form.user.focus();
};
$('export-sources').onclick = async () => {
  const text = exportSources(state.sources);
  try {
    await navigator.clipboard.writeText(text);
    $('source-msg').textContent = 'Sources copied without passwords.';
  } catch {
    window.prompt('Copy the sources:', text);
  }
};
$('import-sources').onclick = () => {
  const text = window.prompt('Paste the exported sources:');
  if (!text) return;
  try {
    const parsed = JSON.parse(text);
    for (const entry of parsed) {
      const values = normalizeSource(entry);
      state.sources = mergeSource(state.sources, values);
    }
    persist();
    fillSources();
    $('source-msg').textContent = `${parsed.length} source(s) imported: type their passwords again.`;
  } catch (error) {
    $('source-msg').textContent = `Import failed: ${error.message}`;
  }
};
$('source-add').onsubmit = async (event) => {
  event.preventDefault();
  const form = event.target;
  $('source-msg').textContent = 'Saving\u2026';
  try {
    const values = normalizeSource(Object.fromEntries(new FormData(form)));
    state.sources = mergeSource(state.sources, values);
    state.current = values.id;
    persist();
    const verdict = await testSource(values);
    state.states.set(values.id, verdict);
    form.reset();
    $('source-msg').textContent = verdict.state === 'ok' ? 'Saved: the source answers.' : `Saved: ${describeState(verdict.state)} \u00b7 ${verdict.detail}`;
    fillSources();
    $('sources').close();
    void checkSamples();
  } catch (error) {
    $('source-msg').textContent = error.message;
  }
};
$('form').onsubmit = (event) => { event.preventDefault(); if ($('q').value.trim()) void search($('q').value.trim()); };
$('run').onclick = async () => {
  const current = source();
  if (!current?.esUrl) { $('request-msg').textContent = 'This source has no Elasticsearch URL: the request box needs one.'; return; }
  let body;
  try {
    body = JSON.parse($('body').value);
  } catch (error) {
    $('request-msg').textContent = `That is not valid JSON: ${error.message}`;
    return;
  }
  $('request-msg').textContent = 'Running\u2026';
  $('out').innerHTML = '<div class="card muted">Running the request\u2026</div>';
  state.shown = [];
  // The request is sent exactly as written, only to the configured cluster and index.
  let json;
  try {
    json = await runBody(current, body);
  } catch (error) {
    $('request-msg').textContent = error.message;
    return;
  }
  $('request-msg').textContent = `${json.hits?.hits?.length ?? 0} hits in ${json.took ?? '?'} ms`;
  const documents = (json.hits?.hits ?? []).map((hit) => ({
    guid: hit.fields?.sord_guid?.[0] ?? hit._id, name: hit.fields?.title_none?.[0] ?? hit._id, ext: hit.fields?.elo_ext?.[0] ?? '',
    mask: hit.fields?.sord_maskName?.[0] ?? '', id: hit.fields?.elo_id?.[0] ?? '', fields: hit.fields ?? {}, highlight: hit.highlight ?? {},
  }));
  const start = state.shown.length;
  state.shown.push(...documents);
  renderResults([{ source: current, state: 'ok', documents, took: json.took ?? 0, engine: 'elasticsearch' }]);
  documents.forEach((_, offset) => { void describe(start + offset); });
};
$('fields').onclick = async () => {
  const current = source();
  if (!current?.esUrl) { $('request-msg').textContent = 'This source has no Elasticsearch URL.'; return; }
  $('request-msg').textContent = 'Reading the mapping\u2026';
  try {
    const names = await indexFields(current);
    $('out').innerHTML = `<div class="card"><pre>${esc(names.join('\n'))}</pre></div>`;
    $('request-msg').textContent = `${names.length} fields`;
  } catch (error) {
    $('request-msg').textContent = error.message;
  }
};
$('out').onclick = async (event) => {
  const action = event.target.closest('[data-do]')?.dataset.do;
  const card = event.target.closest('.hit');
  const item = card ? state.shown[card.dataset.i] : null;
  if (!item) return;
  if (action === 'play') { void play(item); return; }
  if (action !== 'details') return;
  const object = item.object ?? await readObject(source(), item.guid).catch((error) => ({ error: error.message }));
  $('details-title').textContent = item.name;
  $('details-path').textContent = object.error ? object.error : object.path || '(repository root)';
  const rows = object.error ? '' : Object.entries(object.fields ?? {}).map(([name, value]) => `${name}: ${value}`).join('\n') || 'No index fields.';
  $('details-body').innerHTML = object.error ? '' : `<dl class="facts"><dt>Mask</dt><dd>${esc(object.mask || '(none)')}</dd><dt>GUID</dt><dd>${esc(object.id)}</dd></dl><pre>${esc(rows)}</pre>`;
  $('details').showModal();
};
// ---- Audio and video
async function play(entry) {
  const current = source();
  $('player-title').textContent = entry.name || entry.guid;
  $('player-path').textContent = entry.object?.path ?? '';
  $('player-body').replaceChildren(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'Reading the stream from the Indexserver...' }));
  $('player').showModal();
  try {
    if (!entry.object) entry.object = await readObject(current, entry.guid);
    const media = await mediaSource(current, entry.object);
    const element = document.createElement(media.kind === 'video' ? 'video' : 'audio');
    element.controls = true;
    element.autoplay = true;
    element.src = media.url;
    element.onloadedmetadata = () => {
      // A fraction of a second is still a length: round to one decimal below a minute.
      const seconds = Number.isFinite(element.duration)
        ? (element.duration < 60 ? `${element.duration.toFixed(1)} s` : `${Math.round(element.duration / 60)} min`)
        : 'unknown length';
      $('player-path').textContent = [entry.object.path, media.type, `${Math.max(1, Math.round(media.size / 1024))} KB`, seconds].filter(Boolean).join(' \u00b7 ');
    };
    element.onerror = () => $('player-body').append(Object.assign(document.createElement('p'), { className: 'bad', textContent: 'The browser cannot play this format.' }));
    $('player-body').replaceChildren(element);
    $('player').addEventListener('close', () => URL.revokeObjectURL(media.url), { once: true });
  } catch (error) {
    $('player-body').replaceChildren(Object.assign(document.createElement('p'), { className: 'bad', textContent: error.message }));
  }
}

$('list-audio').onclick = () => { void search(mediaQuery('audio')); };
$('list-video').onclick = () => { void search(mediaQuery('video')); };

$('add-samples').onclick = () => fileAll(Samples.SAMPLES.filter((sample) => missing.includes(sample.name)));
$('all-samples').onclick = () => {
  if (!source()) return;
  if (!window.confirm(`File all ${Samples.SAMPLES.length} sample files into ${source().name}, even the ones that are already there?`)) return;
  void fileAll(Samples.SAMPLES);
};
$('configure').onclick = () => { fillSources(); $('sources').showModal(); };
$('pick').onclick = () => $('files').click();
$('files').onchange = () => {
  const list = [...$('files').files].map((file) => ({ name: file.name, content: file }));
  $('files').value = '';
  if (list.length) void fileAll(list);
};

for (const [hue, title, list] of EXAMPLES) {
  const group = document.createElement('details');   // folded until opened
  group.className = 'group';
  group.style.setProperty('--hue', hue);
  group.innerHTML = `<summary>${esc(title)} <span>(${list.length})</span></summary>`;
  for (const [label, query] of list) {
    const button = document.createElement('button');
    button.innerHTML = `${esc(label)}<code>${esc(query)}</code>`;
    button.onclick = () => { void search(query); $('out').scrollIntoView({ behavior: 'smooth' }); };
    group.append(button);
  }
  $('examples').append(group);
}

function renderThemes() {
  const current = loadTheme();
  $('theme-list').replaceChildren(...THEMES.map((theme) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'theme';
    button.setAttribute('aria-pressed', String(theme.id === current));
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = `linear-gradient(115deg, ${theme.colors.join(', ')})`;
    const label = document.createElement('span');
    label.textContent = theme.label;
    button.append(swatch, label);
    button.onclick = () => { rememberAndApply(theme.id); renderThemes(); };
    return button;
  }));
}

function renderModes() {
  const current = loadMode();
  $('mode-list').replaceChildren(...MODES.map((mode) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = mode.label;
    button.setAttribute('aria-pressed', String(mode.id === current));
    button.onclick = () => { rememberModeAndApply(mode.id); renderModes(); };
    return button;
  }));
}

applyTheme(loadTheme());
applyMode(loadMode());
renderThemes();
renderModes();
$('settings-theme').onclick = () => { renderThemes(); renderModes(); $('theme-dialog').showModal(); };
$('theme-close').onclick = () => $('theme-dialog').close();

fillSources();
drawHistory();
showRequest();
void checkSamples();
