import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exportSources, loadSources, mergeSource, normalizeSource, pushHistory, removeSource, saveSources, MAX_HISTORY,
} from '../src/store.js';

const fakeStorage = () => {
  const map = new Map();
  return { getItem: (key) => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key) };
};

test('a source is normalized: trailing slashes, default index, kind-specific fields', () => {
  const elo = normalizeSource({ kind: 'elo', label: '', url: 'https://elo.example:9090/ix-Repository/', user: 'Administrator', password: 'elo' });
  assert.equal(elo.kind, 'elo');
  assert.equal(elo.url, 'https://elo.example:9090/ix-Repository');
  assert.equal(elo.index, '');
  assert.equal(elo.label, 'ELO Indexserver');
  assert.equal(elo.active, true);

  const elastic = normalizeSource({ kind: 'elastic', url: 'http://localhost:9200', user: 'elastic' });
  assert.equal(elastic.index, 'repository');
  assert.equal(elastic.label, 'Elasticsearch');

  const withKey = normalizeSource({ kind: 'elastic', url: 'http://localhost:9200', apiKey: 'abc' });
  assert.equal(withKey.apiKey, 'abc');
  // An api key means nothing to ELO.
  assert.equal(normalizeSource({ kind: 'elo', url: 'http://h:9090', apiKey: 'abc' }).apiKey, '');
});

test('a source without a usable absolute URL is refused, with a message that says what to type', () => {
  assert.throws(() => normalizeSource({ kind: 'elo' }), /The URL is required/);
  assert.throws(() => normalizeSource({ kind: 'elo', url: 'elo.example' }), /must be absolute/);
  assert.throws(() => normalizeSource({ kind: 'elo', url: 'ftp://elo.example' }), /must start with http or https/);
});

test('sources are added, replaced by id and removed', () => {
  const first = normalizeSource({ kind: 'elo', url: 'http://a:9090' });
  const second = normalizeSource({ kind: 'elastic', url: 'http://b:9200' });
  let list = mergeSource([], first);
  list = mergeSource(list, second);
  assert.equal(list.length, 2);
  list = mergeSource(list, { ...first, label: 'Renamed' });
  assert.equal(list.length, 2, 'the same id must replace, not append');
  assert.equal(list[0].label, 'Renamed');
  assert.deepEqual(removeSource(list, first.id).map((entry) => entry.id), [second.id]);
});

test('the store keeps the sources across reloads and survives one broken entry', () => {
  const storage = fakeStorage();
  const source = normalizeSource({ kind: 'elo', url: 'http://a:9090', label: 'Prod', user: 'u', password: 'p' });
  saveSources([source], storage);
  const loaded = loadSources(storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].password, 'p', 'the password stays in this browser');

  storage.setItem('elo-search-explorer.sources.v1', JSON.stringify([{ kind: 'elo', url: 'nope' }, source]));
  const mixed = loadSources(storage);
  assert.equal(mixed.length, 1, 'the broken entry is dropped, the good one stays');

  storage.setItem('elo-search-explorer.sources.v1', 'not json');
  assert.deepEqual(loadSources(storage), []);
});

test('the history is newest first, without repeats and capped', () => {
  let history = [];
  for (let i = 0; i < MAX_HISTORY + 5; i += 1) history = pushHistory(history, `query ${i}`);
  assert.equal(history.length, MAX_HISTORY);
  assert.equal(history[0], `query ${MAX_HISTORY + 4}`);
  const repeated = pushHistory(['a', 'b'], 'b');
  assert.deepEqual(repeated, ['b', 'a']);
  assert.deepEqual(pushHistory(['a'], '   '), ['a'], 'an empty query is not stored');
});

test('exporting the sources leaves the secrets behind', () => {
  const list = [normalizeSource({ kind: 'elo', url: 'http://a:9090', user: 'u', password: 'secret' }),
    normalizeSource({ kind: 'elastic', url: 'http://b:9200', apiKey: 'key' })];
  const text = exportSources(list);
  assert.ok(!text.includes('secret'), 'the password must not travel in the export');
  assert.ok(!text.includes('key'), 'the api key must not travel in the export');
  assert.equal(JSON.parse(text).length, 2);
});
