import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EndpointError, basicToken, callIx, eloBase, probeElo, readElo, searchBody, searchElo, toHit, webLink,
} from '../src/elo.js';

const settings = { kind: 'elo', url: 'http://elo:9090/ix-Repository', user: 'Administrator', password: 'elo' };

const answering = (result) => async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ result }) });

test('the base is the web application: the REST part somebody pasted is dropped', () => {
  assert.equal(eloBase('http://elo:9090/ix-Repository'), 'http://elo:9090/ix-Repository');
  assert.equal(eloBase('http://elo:9090/ix-Repository/'), 'http://elo:9090/ix-Repository');
  assert.equal(eloBase('http://elo:9090/ix-Repository/rest'), 'http://elo:9090/ix-Repository');
  assert.equal(eloBase('http://elo:9090/ix-Repository/rest/IXServicePortIF'), 'http://elo:9090/ix-Repository');
  assert.equal(eloBase('http://host:9090/rest/IXServicePortIF'), 'http://host:9090');
  assert.equal(eloBase('http://elo:9090/'), 'http://elo:9090');
});

test('the search body asks the Indexserver to look in name, full text, memo and index', () => {
  assert.deepEqual(searchBody('factura 2026', 10), {
    findInfo: { findDirect: { query: 'factura 2026', searchInSordName: true, searchInFulltext: true, searchInMemo: true, searchInIndex: true } },
    max: 10,
    sordZ: { bset: '-1' },
  });
  // No query lists documents instead of searching for an empty string.
  assert.deepEqual(searchBody('').findInfo, { findByType: { typeDocuments: true } });
});

test('a hit keeps the three things the page shows, and the web link points at the same host', () => {
  assert.deepEqual(toHit({ guid: 'ABC', name: 'Invoice.pdf', maskName: 'Beleg' }), { id: 'ABC', name: 'Invoice.pdf', mask: 'Beleg' });
  assert.equal(webLink('http://elo:9090/ix-Repository', 'ABC'), 'http://elo:9090/ix-Repository/plugin/de.elo.ix.plugin.proxy/web/pages/startup.jsp?guid=(ABC)');
  assert.equal(basicToken('u', 'p'), Buffer.from('u:p').toString('base64'));
});

test('an unreachable host and a refused operation are different answers', async () => {
  await assert.rejects(
    () => callIx(settings, 'findFirstSords', {}, async () => { throw new TypeError('Failed to fetch'); }),
    (error) => error instanceof EndpointError && error.state === 'unreachable' && /findFirstSords/.test(error.message),
  );
  const refusing = async () => ({ ok: false, status: 401, text: async () => JSON.stringify({ exception: { message: 'Wrong password ticket=SECRET' } }) });
  await assert.rejects(
    () => callIx(settings, 'findFirstSords', {}, refusing),
    (error) => {
      assert.equal(error.state, 'refused');
      assert.match(error.message, /HTTP 401/);
      assert.ok(!error.message.includes('SECRET'), 'a ticket must never be shown');
      return true;
    },
  );
});

test('the search maps the sords, closes the search and sends Basic authentication', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const body = JSON.parse(init.body);
    if (body.findInfo) return { ok: true, status: 200, text: async () => JSON.stringify({ result: { searchId: 'S1', sords: [{ guid: 'A', name: 'a.pdf', maskName: 'Beleg' }, { name: 'no guid' }] } }) };
    return { ok: true, status: 200, text: async () => JSON.stringify({ result: {} }) };
  };
  const found = await searchElo(settings, { query: 'a', max: 5 }, fetchImpl);
  assert.deepEqual(found.hits, [{ id: 'A', name: 'a.pdf', mask: 'Beleg' }], 'a sord without guid is dropped');
  assert.equal(calls.length, 2, 'an open search is closed');
  assert.equal(calls[1].url, 'http://elo:9090/ix-Repository/rest/IXServicePortIF/findClose');
  assert.equal(calls[0].init.headers.authorization, `Basic ${Buffer.from('Administrator:elo').toString('base64')}`);
  assert.equal(calls[0].url, 'http://elo:9090/ix-Repository/rest/IXServicePortIF/findFirstSords');
});

test('reading an object falls back to checkoutSord and keeps the fields and the path', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    const operation = url.split('/').pop();
    seen.push(operation);
    if (operation === 'checkoutDoc') return { ok: false, status: 500, text: async () => JSON.stringify({ exception: { message: 'no document' } }) };
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ result: { sord: { guid: 'A', name: 'Invoice', maskName: 'Beleg', refPaths: [{ pathAsString: '\u00b6Acme\u00b62026\u00b6' }], objKeys: [{ name: 'DX_STATUS', data: ['Done'] }, { name: 'EMPTY', data: [] }] } } }),
    };
  };
  const object = await readElo(settings, 'A', fetchImpl);
  assert.deepEqual(seen, ['checkoutDoc', 'checkoutSord']);
  assert.equal(object.mask, 'Beleg');
  assert.equal(object.path, 'Acme / 2026');
  assert.deepEqual(object.fields, { DX_STATUS: 'Done' });
  assert.match(object.webUrl, /\/ix-Repository\/plugin\/.*startup\.jsp\?guid=\(A\)$/);
});

test('the probe reads one child of the root and reports that the Indexserver answered', async () => {
  const verdict = await probeElo(settings, answering({ sords: [] }));
  assert.equal(verdict.state, 'ok');
  assert.match(verdict.detail, /Indexserver answered/);
});
