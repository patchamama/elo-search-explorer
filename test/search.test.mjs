import test from 'node:test';
import assert from 'node:assert/strict';
import { describeState, runSearch, searchOne, testSource } from '../src/search.js';

const elo = { id: 'e1', kind: 'elo', label: 'ELO', url: 'http://elo:9090', user: 'u', password: 'p', active: true };
const elastic = { id: 'x1', kind: 'elastic', label: 'ES', url: 'http://es:9200', index: 'repository', active: true };

const fetchImpl = async (url) => {
  if (String(url).includes('/IXServicePortIF/')) {
    return { ok: true, status: 200, text: async () => JSON.stringify({ result: { sords: [{ guid: 'A', name: 'a.pdf', maskName: 'Beleg' }] } }) };
  }
  if (String(url).startsWith('http://es:9200/') && String(url).includes('/_search')) {
    return { ok: true, status: 200, text: async () => JSON.stringify({ took: 3, hits: { total: { value: 1 }, hits: [{ _id: 'b', _index: 'repository', fields: { title_none: ['B'] } }] } }) };
  }
  if (String(url) === 'http://es:9200/') {
    // The probe reads the cluster root.
    return { ok: true, status: 200, text: async () => JSON.stringify({ cluster_name: 'es-cluster', version: { number: '8.13.0' } }) };
  }
  // Everything else is a host that does not answer: the promise rejects, like a browser with no CORS would.
  throw new TypeError('Failed to fetch');
};

test('one source failing never hides the answer of another', async () => {
  const broken = { ...elastic, id: 'x2', url: 'http://down:9200' };
  const results = await runSearch([elo, elastic, broken], 'invoice', { fetchImpl });
  assert.equal(results.length, 3);
  assert.deepEqual(results.map((result) => result.state), ['ok', 'ok', 'unreachable']);
  assert.equal(results[0].hits[0].name, 'a.pdf');
  assert.equal(results[1].hits[0].title, 'B');
  assert.match(results[2].error, /Failed to fetch/);
});

test('inactive sources are not queried at all', async () => {
  let touched = 0;
  const results = await runSearch([{ ...elo, active: false }, elastic], 'x', {
    fetchImpl: async (url, init) => { touched += 1; return fetchImpl(url, init); },
  });
  assert.equal(results.length, 1);
  assert.equal(touched, 1);
});

test('a refusing endpoint is reported as refused, not as unreachable', async () => {
  const refusing = async () => ({ ok: false, status: 500, text: async () => JSON.stringify({ exception: { message: 'boom' } }) });
  const result = await searchOne(elo, 'x', { fetchImpl: refusing });
  assert.equal(result.state, 'refused');
  assert.match(result.error, /boom/);
});

test('testing a source maps the verdict and its text', async () => {
  assert.deepEqual(await testSource(elastic, { fetchImpl }), { state: 'ok', detail: 'es-cluster 8.13.0 answered', ms: 0 });
  const down = await testSource({ ...elastic, url: 'http://down:9200' }, { fetchImpl });
  assert.equal(down.state, 'unreachable');
  assert.equal(describeState('refused'), 'the endpoint answered with an error');
  assert.equal(describeState('ok'), 'answers');
  assert.match(describeState('unreachable'), /CORS/);
  assert.equal(describeState('unknown'), 'not checked yet');
});
