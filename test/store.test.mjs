import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HISTORY_KEY, SOURCES_KEY, exportSources, loadHistory, loadSources, mergeSource, normalizeSource, pushHistory, removeSource, saveHistory, saveSources,
} from '../src/store.js';

const fakeStorage = () => {
  const map = new Map();
  return { getItem: (key) => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)) };
};

test('a source is one ELO installation, with an optional Elasticsearch URL', () => {
  const elo = normalizeSource({ name: 'Lab', url: 'http://elo:9090/repository/ix/', user: 'Administrator', password: 'elo' });
  assert.equal(elo.name, 'Lab');
  assert.equal(elo.url, 'http://elo:9090/repository/ix');
  assert.equal(elo.esUrl, '', 'without an Elasticsearch URL the search uses the Indexserver');
  assert.equal(elo.user, 'Administrator');

  const both = normalizeSource({ name: 'Prod', url: 'http://elo:9090/ix-Repo', esUrl: 'https://es:9200/', esUser: 'elastic', esPassword: 'x' });
  assert.equal(both.esUrl, 'https://es:9200');
  assert.equal(both.esUser, 'elastic');
  assert.equal(both.esPassword, 'x');
});

test('the URLs are validated before anything is stored', () => {
  assert.throws(() => normalizeSource({ name: 'x' }), /Indexserver URL is required/);
  assert.throws(() => normalizeSource({ name: 'x', url: 'not a url' }), /must be absolute/);
  assert.throws(() => normalizeSource({ name: 'x', url: 'elo:9090' }), /must start with http or https/);
  assert.throws(() => normalizeSource({ name: 'x', url: 'http://a:9090', esUrl: 'nope' }), /Elasticsearch URL must be absolute/);
  assert.throws(() => normalizeSource({ name: 'x', url: 'ftp://a' }), /must start with http or https/);
});

test('sources are added, replaced by id and removed', () => {
  const first = normalizeSource({ name: 'A', url: 'http://a:9090' });
  const second = normalizeSource({ name: 'B', url: 'http://b:9090' });
  let list = mergeSource([], first);
  list = mergeSource(list, second);
  assert.deepEqual(list.map((entry) => entry.name), ['A', 'B']);
  list = mergeSource(list, { ...first, name: 'A renamed' });
  assert.deepEqual(list.map((entry) => entry.name), ['A renamed', 'B'], 'the same id replaces');
  assert.deepEqual(removeSource(list, first.id).map((entry) => entry.name), ['B']);
});

test('the store keeps the sources and drops one broken entry instead of all of them', () => {
  const storage = fakeStorage();
  const good = normalizeSource({ name: 'Lab', url: 'http://a:9090', user: 'u', password: 'p' });
  storage.setItem(SOURCES_KEY, JSON.stringify([{ name: 'broken' }, good]));
  const loaded = loadSources(storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].password, 'p');
  saveSources(loaded, storage);
  assert.equal(loadSources(storage).length, 1);
  storage.setItem(SOURCES_KEY, 'not json');
  assert.deepEqual(loadSources(storage), []);
});

test('the history keeps the same key the explorer always used, newest first and capped', () => {
  assert.equal(HISTORY_KEY, 'eloSearchHistory');
  let history = [];
  for (let i = 0; i < 25; i += 1) history = pushHistory(history, `q${i}`);
  assert.equal(history.length, 20);
  assert.equal(history[0], 'q24');
  assert.deepEqual(pushHistory(['a', 'b'], 'b'), ['b', 'a']);
  assert.deepEqual(pushHistory(['a'], '  '), ['a']);
  const storage = fakeStorage();
  saveHistory(history, storage);
  assert.deepEqual(loadHistory(storage), history);
});

test('the export leaves both passwords behind', () => {
  const list = [
    normalizeSource({ name: 'A', url: 'http://a:9090', user: 'u', password: 'secret' }),
    normalizeSource({ name: 'B', url: 'http://b:9090', esUrl: 'https://es:9200', esPassword: 'es-secret' }),
  ];
  const text = exportSources(list);
  assert.ok(!text.includes('secret'), 'no password may travel in the export');
  assert.ok(!text.includes('es-secret'), 'no Elasticsearch password either');
  assert.equal(JSON.parse(text).length, 2);
});
