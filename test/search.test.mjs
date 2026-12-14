import test from 'node:test';
import assert from 'node:assert/strict';
import { describeState, indexFields, readObject, runSearch, searchOne, testSource } from '../src/search.js';

const withEs = { id: 'a', name: 'Prod', url: 'http://elo:9090/ix-Repo', user: 'u', password: 'p', esUrl: 'http://es:9200', esUser: 'elastic', esPassword: 'x', active: true };
const ixOnly = { id: 'b', name: 'Lab', url: 'http://elo:9090/ix-Repo', user: 'u', password: 'p', esUrl: '', active: true };

const fetchImpl = async (url, init = {}) => {
  const target = String(url);
  const body = init.body ? JSON.parse(init.body) : {};
  if (target.startsWith('http://es:9200/') && target.endsWith('/_search')) {
    // The entries lookup is the one with a terms filter.
    if (body.query?.bool) return { ok: true, status: 200, text: async () => JSON.stringify({ hits: { hits: [{ fields: { sord_guid: ['G1'], title_none: ['Invoice 2026'], sord_maskName: ['Beleg'] } }] } }) };
    return { ok: true, status: 200, text: async () => JSON.stringify({ took: 5, hits: { hits: [{ _id: 'c1', fields: { sord_guid: ['G1'] }, highlight: { summary_none: ['a invoice'] } }] } }) };
  }
  if (target === 'http://es:9200/') {
    return { ok: true, status: 200, text: async () => JSON.stringify({ cluster_name: 'elo-cluster', version: { number: '8.13.0' } }) };
  }
  if (target.startsWith('http://elo:9090/') && target.includes('/IXServicePortIF/findFirstSords')) {
    return { ok: true, status: 200, text: async () => JSON.stringify({ result: { sords: [{ guid: 'X1', name: 'scan.pdf', maskName: 'Beleg' }] } }) };
  }
  if (target.startsWith('http://elo:9090/') && target.includes('/IXServicePortIF/')) return { ok: true, status: 200, text: async () => JSON.stringify({ result: {} }) };
  throw new TypeError('Failed to fetch');
};

test('a source with an Elasticsearch URL searches the iSearch index and merges the entries', async () => {
  const result = await searchOne(withEs, 'invoice', { fetchImpl });
  assert.equal(result.state, 'ok');
  assert.equal(result.engine, 'elasticsearch');
  assert.equal(result.documents.length, 1);
  assert.equal(result.documents[0].name, 'Invoice 2026');
  assert.equal(result.documents[0].mask, 'Beleg');
  assert.equal(result.documents[0].ext, '');
});

test('a source without one searches the Indexserver through findDirect', async () => {
  const result = await searchOne(ixOnly, 'scan', { fetchImpl });
  assert.equal(result.state, 'ok');
  assert.equal(result.engine, 'indexserver');
  assert.deepEqual(result.documents.map((document) => document.name), ['scan.pdf']);
  assert.equal(result.documents[0].ext, 'pdf');
});

test('one source failing never hides the answer of another', async () => {
  const results = await runSearch([withEs, ixOnly], 'invoice', { fetchImpl });
  assert.deepEqual(results.map((result) => result.state), ['ok', 'ok']);
  assert.deepEqual(results.map((result) => result.engine), ['elasticsearch', 'indexserver']);

  const down = { ...ixOnly, id: 'c', url: 'http://down:9090' };
  const mixed = await runSearch([withEs, down], 'invoice', { fetchImpl });
  assert.deepEqual(mixed.map((result) => result.state), ['ok', 'unreachable']);
  assert.match(mixed[1].error, /Failed to fetch/);
});

test('the state of a source is its own: refused and unreachable are different', async () => {
  const refused = async () => ({ ok: false, status: 500, text: async () => JSON.stringify({ exception: { message: 'no permission' } }) });
  const result = await searchOne(ixOnly, 'x', { fetchImpl: refused });
  assert.equal(result.state, 'refused');
  assert.match(result.error, /no permission/);
  assert.equal((await testSource(withEs, { fetchImpl })).state, 'ok');
  assert.equal((await testSource({ ...ixOnly, url: 'http://down:9090' }, { fetchImpl })).state, 'unreachable');
  assert.equal(describeState('refused'), 'the endpoint answered with an error');
  assert.match(describeState('unreachable'), /CORS/);
});

test('the index fields, the object detail and the state text go through the source client', async () => {
  const names = await indexFields(withEs, { fetchImpl: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ repository: { mappings: { properties: { title_none: { type: 'text' } } } } }) }) });
  assert.deepEqual(names, ['title_none (text)']);

  const object = await readObject(ixOnly, 'X1', { fetchImpl: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ result: { sord: { guid: 'X1', name: 'scan.pdf', maskName: 'Beleg', objKeys: [{ name: 'DX_STATUS', data: ['Done'] }] }, document: { docs: [{ ext: 'pdf' }] } } }) }) });
  assert.equal(object.ext, 'pdf');
  assert.equal(object.mask, 'Beleg');
  assert.deepEqual(object.fields, { DX_STATUS: 'Done' });
  assert.match(object.webUrl, /\/ix-Repo\/plugin\/.*guid=\(X1\)$/);
});
