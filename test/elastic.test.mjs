import test from 'node:test';
import assert from 'node:assert/strict';
import { EndpointError } from '../src/elo.js';
import { esBase, indexOf, probeElastic, searchBody, searchElastic, toHit } from '../src/elastic.js';

const settings = { kind: 'elastic', url: 'http://elastic:9200/', index: 'repository', user: 'elastic', password: 'changeme' };

const answer = (payload, { ok = true, status = 200 } = {}) => async () => ({ ok, status, text: async () => JSON.stringify(payload) });

test('the base is trimmed and the index default is repository', () => {
  assert.equal(esBase('http://elastic:9200/'), 'http://elastic:9200');
  assert.equal(indexOf({ index: '' }), 'repository');
  assert.equal(indexOf({ index: 'invoices' }), 'invoices');
});

test('the query searches every field unless fields are given, and only highlights known fields', () => {
  const wildcard = searchBody('invoice', { size: 5 });
  assert.deepEqual(wildcard.query.multi_match, { query: 'invoice', fields: ['*'], type: 'best_fields' });
  assert.equal(wildcard.size, 5);
  assert.equal(wildcard.track_total_hits, true);
  assert.equal(wildcard.highlight, undefined, 'a wildcard highlight is not accepted everywhere');

  const known = searchBody('invoice', { fields: ['title_none', 'sord_guid'] });
  assert.deepEqual(known.highlight, { fields: { title_none: {}, sord_guid: {} } });
});

test('a hit takes its title from the fields or the source, and keeps its score and index', () => {
  assert.deepEqual(toHit({ _id: '1', _index: 'repository', _score: 2.5, fields: { title_none: ['Invoice 2026'] } }),
    { id: '1', index: 'repository', score: 2.5, title: 'Invoice 2026', fields: { title_none: ['Invoice 2026'] } });
  assert.equal(toHit({ _id: '2', _source: { name: 'scan.pdf' } }).title, 'scan.pdf');
  assert.equal(toHit({ _id: '3' }).title, '3');
  assert.equal(toHit({ _id: '4' }).score, null);
});

test('the search posts to the index, authenticates and reads both total forms', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return answer({ took: 7, hits: { total: { value: 42 }, hits: [{ _id: 'a', _index: 'repository', _score: 1, fields: { title_none: ['A'] } }] } })();
  };
  const found = await searchElastic(settings, { query: 'a', size: 5 }, fetchImpl);
  assert.equal(calls[0].url, 'http://elastic:9200/repository/_search');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.authorization, `Basic ${Buffer.from('elastic:changeme').toString('base64')}`);
  assert.equal(found.total, 42);
  assert.equal(found.took, 7);
  assert.deepEqual(found.hits.map((hit) => hit.id), ['a']);
  // Older clusters answer the total with a bare number.
  const older = await searchElastic(settings, { query: 'a' }, answer({ hits: { total: 3, hits: [] } }));
  assert.equal(older.total, 3);
});

test('an api key replaces the basic credentials, and a refused query says why', async () => {
  const calls = [];
  const keyed = { ...settings, apiKey: 'BASE64KEY' };
  assert.equal((await searchElastic(keyed, { query: 'x' }, async (url, init) => { calls.push(init); return answer({ hits: { total: 1, hits: [] } })(); })).total, 1);
  assert.equal(calls[0].headers.authorization, 'ApiKey BASE64KEY');

  await assert.rejects(
    () => searchElastic(settings, { query: 'x' }, answer({ error: { reason: 'index_not_found_exception' } }, { ok: false, status: 404 })),
    (error) => error instanceof EndpointError && error.state === 'refused' && /index_not_found_exception/.test(error.message),
  );
  await assert.rejects(
    () => searchElastic(settings, { query: 'x' }, async () => { throw new TypeError('Failed to fetch'); }),
    (error) => error.state === 'unreachable',
  );
});

test('the probe reads the cluster root and reports its name', async () => {
  const verdict = await probeElastic(settings, answer({ cluster_name: 'elo-cluster', version: { number: '8.13.0' } }));
  assert.equal(verdict.state, 'ok');
  assert.match(verdict.detail, /elo-cluster 8\.13\.0/);
});
