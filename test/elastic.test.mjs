import test from 'node:test';
import assert from 'node:assert/strict';
import { EndpointError } from '../src/elo.js';
import {
  describeDocument, documentsFrom, indexOf, lookupEntries, mappingFields, probeElastic, requestBody, runBody, search,
} from '../src/elastic.js';

const source = { id: 's1', name: 'Prod', url: 'http://elo:9090/ix-Repo', esUrl: 'http://es:9200', esUser: 'elastic', esPassword: 'changeme' };

const answer = (payload, { ok = true, status = 200 } = {}) => async () => ({ ok, status, text: async () => JSON.stringify(payload) });

test('the request is the one the explorer always sent: query_string, stored fields and highlights', () => {
  assert.deepEqual(requestBody('invoice AND 2026', 10), {
    size: 10,
    query: { query_string: { query: 'invoice AND 2026', default_operator: 'AND' } },
    stored_fields: ['*'],
    highlight: { require_field_match: false, fields: { '*': { fragment_size: 160, number_of_fragments: 3 } } },
  });
  assert.equal(indexOf({}), 'repository');
});

test('the hits and the entries become one document per GUID, with the entry fields merged in', () => {
  const entries = new Map([['G1', { title_none: ['Invoice 2026'], sord_maskName: ['Beleg'], elo_id: [12] }]]);
  const documents = documentsFrom([
    { _id: 'content-1', fields: { sord_guid: ['G1'] }, highlight: { summary_none: ['<em>invoice</em>'] } },
    { _id: 'content-2', fields: { sord_guid: ['G1'] }, highlight: { text: ['more'] } },
  ], entries);
  assert.equal(documents.length, 1, 'two content hits of the same entry are one document');
  assert.deepEqual(documents[0].fields.title_none, ['Invoice 2026']);
  assert.deepEqual(Object.keys(documents[0].highlight).sort(), ['summary_none', 'text']);
  assert.deepEqual(describeDocument(documents[0]), {
    guid: 'G1', name: 'Invoice 2026', ext: '', mask: 'Beleg', id: 12,
    fields: documents[0].fields, highlight: documents[0].highlight,
  });
});

test('the document card takes its name and extension from the fields or from the name itself', () => {
  assert.equal(describeDocument({ guid: 'x', fields: { title_none: ['note.pdf'] } }).ext, 'pdf');
  assert.equal(describeDocument({ guid: 'x', fields: { title_none: ['a.txt'], elo_ext: ['xml'] } }).ext, 'xml', 'the index wins over the name');
  assert.equal(describeDocument({ guid: 'x', fields: {} }).name, '(content)');
});

test('the search posts to the index, the entries are read with one terms filter and the mapping is listed', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (String(url).includes('/_mapping')) return answer({ repository: { mappings: { properties: { title_none: { type: 'text' }, sord_guid: { type: 'keyword' } } } } })();
    const body = JSON.parse(init.body);
    if (body.query?.bool) return answer({ hits: { hits: [{ fields: { sord_guid: ['G1'], title_none: ['Invoice'] } }] } })();
    return answer({ took: 7, hits: { hits: [{ _id: 'c1', fields: { sord_guid: ['G1'] }, highlight: { summary_none: ['a'] } }] } })();
  };
  const found = await search(source, 'invoice', { fetchImpl });
  assert.equal(calls[0].url, 'http://es:9200/repository/_search');
  assert.equal(calls[0].init.headers.authorization, `Basic ${Buffer.from('elastic:changeme').toString('base64')}`);
  assert.equal(found.took, 7);
  const entries = await lookupEntries(source, ['G1'], { fetchImpl });
  assert.deepEqual(entries.get('G1').title_none, ['Invoice']);
  assert.deepEqual(await mappingFields(source, { fetchImpl }), ['sord_guid (keyword)', 'title_none (text)']);
});

test('the editable request is sent as written, and a refusal says why', async () => {
  let sent = null;
  const ok = await runBody(source, { size: 1, query: { match_all: {} } }, { fetchImpl: async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return answer({ hits: { hits: [] }, took: 1 })(); } });
  assert.deepEqual(sent.body, { size: 1, query: { match_all: {} } });
  assert.equal(sent.url, 'http://es:9200/repository/_search');
  assert.equal(ok.took, 1);

  await assert.rejects(() => runBody(source, {}, { fetchImpl: answer({ error: { root_cause: [{ reason: 'index_not_found_exception' }] } }, { ok: false, status: 404 }) }),
    (error) => error instanceof EndpointError && error.state === 'refused' && /index_not_found_exception/.test(error.message));
  await assert.rejects(() => runBody(source, {}, { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }),
    (error) => error.state === 'unreachable');
});

test('the probe reads the cluster root and reports its name and version', async () => {
  const verdict = await probeElastic(source, answer({ cluster_name: 'elo-cluster', version: { number: '8.13.0' } }));
  assert.equal(verdict.state, 'ok');
  assert.match(verdict.detail, /elo-cluster 8\.13\.0/);
});
