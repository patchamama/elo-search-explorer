import test from 'node:test';
import assert from 'node:assert/strict';
import * as Samples from '../src/samples.js';

test('the sample documents travel with the page, invoices with their readable copy', () => {
  assert.ok(Samples.SAMPLES.length > 10, 'the explorer always shipped a rich set of samples');
  const names = Samples.SAMPLES.map((sample) => sample.name);
  assert.ok(names.some((name) => name.endsWith('.xml') && name.startsWith('invoice')));
  assert.ok(names.some((name) => name.endsWith('.txt') && name.startsWith('invoice')), 'the XML invoices also come as text, which ELO indexes');
  assert.ok(names.some((name) => name.endsWith('.docx')) && names.some((name) => name.endsWith('.pdf')));
  assert.equal(Samples.FOLDER, 'ELO Explorer samples');
});

test('the samples are filed through the Indexserver client of the page, never through a backend', async () => {
  const calls = [];
  const ix = {
    call: async (operation, body) => {
      calls.push({ operation, body });
      if (operation === 'checkoutSord') {
        // The folder exists, the files do not: exactly what the explorer finds on a fresh repository.
        const inside = String(body.objId).split('\u00b6').filter(Boolean).slice(1);
        if (inside.length <= 1) return { sord: { id: 42, name: 'ELO Explorer samples' } };
        throw new Error('The filing path does not exist (5023)');
      }
      if (operation === 'findFirstSords') return { sords: [{ id: 42, name: 'ELO Explorer samples', type: 1 }] };
      if (operation === 'createDoc') return { sord: { path: 'p', name: '', details: {} } };
      if (operation === 'checkinDocBegin') return { docs: [{ url: 'http://elo:9090/ix-Repo/rest/upload?ticket=T' }] };
      return { ok: true };
    },
    upload: async (url, blob) => { calls.push({ upload: url, size: blob.size }); return '<ok/>'; },
  };
  const missing = await Samples.missing(ix);
  assert.ok(missing.length > 0);
  const folder = await Samples.folder(ix);
  assert.equal(folder, 42);
  await Samples.upload(ix, folder, 'invoice-2026-0001-hardware.xml', 'content');
  assert.deepEqual(calls.filter((call) => call.upload).map((call) => call.upload), ['http://elo:9090/ix-Repo/rest/upload?ticket=T']);
  assert.ok(calls.some((call) => call.operation === 'checkinDocEnd'), 'the document is closed after the upload');
  assert.ok(calls.some((call) => call.operation === 'createDoc' && call.body.parentId === '42'));
});

test('once the files are filed, nothing is missing and filing is not offered again', async () => {
  const present = new Set(Samples.SAMPLES.map((sample) => sample.name.replace(/[\u00b6\\/]/g, '-')));
  const ix = {
    call: async (operation, body) => {
      if (operation !== 'checkoutSord') return {};
      const inside = String(body.objId).split('\u00b6').filter(Boolean).slice(1);
      if (inside.length <= 1) return { sord: { id: 99, name: 'ELO Explorer samples' } };
      const name = inside[inside.length - 1];
      if (!present.has(name)) throw new Error('invalid filing path (5023)');
      return { sord: { id: 500, name } };
    },
  };
  assert.deepEqual(await Samples.missing(ix), [], 'every sample is already in the repository');
});
